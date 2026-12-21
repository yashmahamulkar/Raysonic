# YOLOv8 inference with onnxruntime + OpenCV only (no torch / ultralytics).
# Mirrors ultralytics' predict(): letterbox (stride-32 padding), confidence filter, class-aware NMS.
from __future__ import annotations

import cv2
import numpy as np
import onnxruntime as ort


class OnnxYolo:
    def __init__(self, model_path: str, conf: float = 0.55, iou: float = 0.7, max_det: int = 300, threads: int = 0) -> None:
        opts = ort.SessionOptions()
        opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        # 0 lets onnxruntime pick; 1 is fastest on fractional-CPU hosts (Lambda at 512 MB, Render free)
        opts.intra_op_num_threads = threads
        opts.inter_op_num_threads = 1
        self.session = ort.InferenceSession(model_path, sess_options=opts, providers=["CPUExecutionProvider"])
        inp = self.session.get_inputs()[0]
        self.input_name = inp.name
        # A dynamic-shape export (see tools/export_onnx.py) allows minimal padding like ultralytics
        self.dynamic = not isinstance(inp.shape[2], int)
        self.size = 640 if self.dynamic else int(inp.shape[2])
        self.conf, self.iou, self.max_det = conf, iou, max_det

    def _letterbox(self, img: np.ndarray) -> tuple[np.ndarray, float, tuple[float, float]]:
        # Resize keeping aspect ratio, pad to a square with grey (114) like ultralytics
        h, w = img.shape[:2]
        r = min(self.size / h, self.size / w)
        nw, nh = int(round(w * r)), int(round(h * r))
        dw, dh = self.size - nw, self.size - nh
        if self.dynamic:
            # Pad only to the next multiple of the model stride (32)
            dw, dh = dw % 32, dh % 32
        dw, dh = dw / 2, dh / 2
        if (w, h) != (nw, nh):
            img = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LINEAR)
        top, bottom = int(round(dh - 0.1)), int(round(dh + 0.1))
        left, right = int(round(dw - 0.1)), int(round(dw + 0.1))
        img = cv2.copyMakeBorder(img, top, bottom, left, right, cv2.BORDER_CONSTANT, value=(114, 114, 114))
        return img, r, (left, top)

    def predict(self, img_bgr: np.ndarray) -> list[dict]:
        # Returns [{"box": [x1, y1, x2, y2], "conf": float, "cls": int}] in original pixel coordinates
        h0, w0 = img_bgr.shape[:2]
        lb, _, _ = self._letterbox(img_bgr)
        # Map boxes back exactly like ultralytics' scale_boxes(): gain and padding are
        # recomputed from the padded input shape, not from the resize ratio
        lh, lw = lb.shape[:2]
        r = min(lh / h0, lw / w0)
        pad_x, pad_y = round((lw - w0 * r) / 2 - 0.1), round((lh - h0 * r) / 2 - 0.1)
        blob = cv2.cvtColor(lb, cv2.COLOR_BGR2RGB).transpose(2, 0, 1)[None].astype(np.float32) / 255.0
        out = self.session.run(None, {self.input_name: blob})[0][0]  # (4 + classes, anchors)
        preds = out.T
        scores = preds[:, 4:]
        cls = scores.argmax(1)
        conf = scores[np.arange(len(cls)), cls]
        keep = conf > self.conf
        if not keep.any():
            return []
        xywh, conf, cls = preds[keep, :4], conf[keep], cls[keep]
        x1y1 = xywh[:, :2] - xywh[:, 2:] / 2
        boxes = np.concatenate([x1y1, x1y1 + xywh[:, 2:]], axis=1)
        # Class-aware NMS: offset boxes per class so classes never suppress each other
        offset = cls[:, None].astype(np.float32) * 7680.0
        nms_boxes = boxes + offset
        idx = cv2.dnn.NMSBoxes(
            [[float(b[0]), float(b[1]), float(b[2] - b[0]), float(b[3] - b[1])] for b in nms_boxes],
            conf.tolist(), self.conf, self.iou,
        )
        idx = np.array(idx).reshape(-1)[: self.max_det]
        results = []
        for i in idx:
            x1, y1, x2, y2 = boxes[i]
            # Undo letterbox, clip to the image
            x1 = float(np.clip((x1 - pad_x) / r, 0, w0)); x2 = float(np.clip((x2 - pad_x) / r, 0, w0))
            y1 = float(np.clip((y1 - pad_y) / r, 0, h0)); y2 = float(np.clip((y2 - pad_y) / r, 0, h0))
            results.append({"box": [x1, y1, x2, y2], "conf": float(conf[i]), "cls": int(cls[i])})
        return results
