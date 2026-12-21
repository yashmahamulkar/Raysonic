import base64
import math
import threading
import time
from typing import Any, Optional
import cv2
import numpy as np
from bytetrack import ByteTracker
from config import get_settings
from onnx_detector import OnnxYolo

CLASS_NAMES = ["female", "male"]
LOW_LIGHT_THRESHOLD = 85.0
LOITERING_SECONDS = 15.0
FOLLOWING_STREAK_FRAMES = 8


def enhance_low_light(img: np.ndarray, mode: str = "auto") -> tuple[np.ndarray, bool, float]:
    """Apply CLAHE + gamma boost based on mode ('auto', 'force', or 'off')."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    mean_luma = float(gray.mean())
    if mode == "off":
        return img, False, round(mean_luma, 1)
    if mode != "force" and mean_luma >= LOW_LIGHT_THRESHOLD:
        return img, False, round(mean_luma, 1)

    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    l_eq = clahe.apply(l_ch)
    merged = cv2.merge((l_eq, a_ch, b_ch))
    enhanced = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)

    inv_gamma = 1.0 / 1.35
    table = np.array([((i / 255.0) ** inv_gamma) * 255 for i in range(256)], dtype=np.uint8)
    enhanced = cv2.LUT(enhanced, table)
    return enhanced, True, round(mean_luma, 1)


class GenderDetector:
    """Thread-safe singleton wrapper around the YOLO gender detection & tracking model."""

    _instance: Optional["GenderDetector"] = None
    _lock = threading.Lock()

    def __init__(self, model_path: str, conf: float = 0.55, threads: int = 0) -> None:
        self.conf = conf
        self.model = OnnxYolo(model_path, conf=conf, threads=threads)
        self.tracker = ByteTracker()
        self._track_lock = threading.Lock()
        self._track_first_seen: dict[int, float] = {}
        self._proximity_streaks: dict[tuple[int, int], int] = {}

    @classmethod
    def get_instance(cls) -> "GenderDetector":
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    settings = get_settings()
                    cls._instance = cls(
                        model_path=settings.MODEL_PATH,
                        conf=settings.CONFIDENCE_THRESHOLD,
                        threads=settings.ORT_THREADS,
                    )
        return cls._instance

    def detect_bytes(
        self,
        image_bytes: bytes,
        annotate: bool = True,
        track: bool = False,
        enhance_mode: str = "auto",
    ) -> dict[str, Any]:
        """Run YOLO detection (or ByteTrack tracking) with automatic or forced low-light enhancement."""
        np_arr = np.frombuffer(image_bytes, dtype=np.uint8)
        raw_img = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if raw_img is None:
            raise ValueError("Invalid or corrupted image frame")

        img, low_light_enhanced, brightness = enhance_low_light(raw_img, mode=enhance_mode)
        img_h, img_w = img.shape[:2]

        # (xyxy, track_id or None, confidence, class index) per box
        boxes = [(d["box"], None, d["conf"], d["cls"]) for d in self.model.predict(img)]
        if track and boxes:
            # Same rule as the old ultralytics pipeline: frames with no detections skip the
            # tracker, and if no track is confirmed yet the raw detections are returned without IDs
            with self._track_lock:
                tracks = self.tracker.update(
                    np.array([b[0] for b in boxes], dtype=np.float64),
                    np.array([b[2] for b in boxes], dtype=np.float64),
                    np.array([b[3] for b in boxes]),
                )
            if tracks:
                # Kalman-smoothed boxes can leave the frame: clip like ultralytics' Results.update
                clip = np.array([img_w, img_h, img_w, img_h], dtype=np.float64)
                boxes = [(np.clip(xyxy, 0, clip).tolist(), tid, score, cls) for xyxy, tid, score, cls, _ in tracks]

        male_count = 0
        female_count = 0
        detections: list[dict[str, Any]] = []
        male_centers: list[tuple[int, float, float]] = []
        female_centers: list[tuple[int, float, float]] = []
        active_ids: set[int] = set()
        loitering_ids: list[int] = []
        following_pairs: list[tuple[int, int]] = []
        now = time.time()

        for xyxy, box_id, score, cls_idx in boxes:
            x1, y1, x2, y2 = map(int, xyxy)
            confidence = round(float(score), 2)
            label = CLASS_NAMES[cls_idx] if 0 <= cls_idx < len(CLASS_NAMES) else str(cls_idx)

            track_id: Optional[int] = None
            if track and box_id is not None:
                track_id = int(box_id)
                active_ids.add(track_id)
                if track_id not in self._track_first_seen:
                    self._track_first_seen[track_id] = now
                elif now - self._track_first_seen[track_id] >= LOITERING_SECONDS:
                    loitering_ids.append(track_id)

            cx, cy = (x1 + x2) / 2.0, (y1 + y2) / 2.0
            if label == "male":
                male_count += 1
                color = (255, 100, 50)
                if track_id is not None:
                    male_centers.append((track_id, cx, cy))
            elif label == "female":
                female_count += 1
                color = (100, 50, 255)
                if track_id is not None:
                    female_centers.append((track_id, cx, cy))
            else:
                color = (200, 200, 200)

            detections.append(
                {
                    "label": label,
                    "confidence": confidence,
                    "bbox": [x1, y1, x2, y2],
                    "track_id": track_id,
                }
            )

            if annotate:
                is_flagged = track_id is not None and track_id in loitering_ids
                box_color = (0, 165, 255) if is_flagged else color
                cv2.rectangle(img, (x1, y1), (x2, y2), box_color, 2)
                tag = f"#{track_id} {label} {confidence:.2f}" if track_id is not None else f"{label} {confidence:.2f}"
                cv2.putText(
                    img,
                    tag,
                    (x1, max(20, y1 - 8)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.6,
                    box_color,
                    2,
                )

        # Evaluate proximity / following streaks between male and female track IDs
        if track:
            for tid in list(self._track_first_seen.keys()):
                if tid not in active_ids:
                    del self._track_first_seen[tid]

            current_pairs: set[tuple[int, int]] = set()
            dist_threshold = 0.25 * max(img_w, 1)
            for m_id, mx, my in male_centers:
                for f_id, fx, fy in female_centers:
                    if math.hypot(mx - fx, my - fy) <= dist_threshold:
                        pair = (m_id, f_id)
                        current_pairs.add(pair)
                        self._proximity_streaks[pair] = self._proximity_streaks.get(pair, 0) + 1
                        if self._proximity_streaks[pair] >= FOLLOWING_STREAK_FRAMES:
                            following_pairs.append(pair)

            for pair in list(self._proximity_streaks.keys()):
                if pair not in current_pairs:
                    del self._proximity_streaks[pair]

        loitering_detected = bool(loitering_ids) and female_count >= 1
        following_detected = len(following_pairs) > 0

        annotated_b64: Optional[str] = None
        if annotate:
            hud = f"Males: {male_count}  Females: {female_count}"
            if track:
                hud += f"  IDs: {len(active_ids)}"
            cv2.putText(img, hud, (12, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (0, 255, 255), 2)
            if low_light_enhanced:
                cv2.putText(img, "NIGHT ENHANCE ON", (12, 54), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (75, 213, 197), 2)
            if following_detected:
                cv2.putText(img, "ALERT: FOLLOWING DETECTED", (12, img_h - 16), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (0, 0, 255), 2)
            elif loitering_detected:
                cv2.putText(img, "WATCH: LOITERING DETECTED", (12, img_h - 16), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (0, 165, 255), 2)

            ok, buffer = cv2.imencode(".jpg", img, [int(cv2.IMWRITE_JPEG_QUALITY), 80])
            if ok:
                encoded = base64.b64encode(buffer.tobytes()).decode("utf-8")
                annotated_b64 = f"data:image/jpeg;base64,{encoded}"

        return {
            "male_count": male_count,
            "female_count": female_count,
            "tracked_count": len(active_ids),
            "low_light_enhanced": low_light_enhanced,
            "brightness": brightness,
            "loitering_detected": loitering_detected,
            "following_detected": following_detected,
            "detections": detections,
            "annotated_frame": annotated_b64,
        }


def decode_base64_frame(frame_str: str) -> bytes:
    """Decode a base64 or data-URI image string into raw bytes."""
    if "," in frame_str:
        frame_str = frame_str.split(",", 1)[1]
    return base64.b64decode(frame_str)
