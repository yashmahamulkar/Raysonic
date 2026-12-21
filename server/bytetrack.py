# ByteTrack multi-object tracker in plain numpy (plus the tiny `lap` solver).
# Mirrors the behaviour of ultralytics' BYTETracker with its default bytetrack.yaml,
# so track IDs, lost/re-found tracks and Kalman-smoothed boxes match the previous
# torch-based pipeline, without importing torch or ultralytics.
from __future__ import annotations

import lap
import numpy as np

# Same defaults as ultralytics/cfg/trackers/bytetrack.yaml
TRACK_HIGH_THRESH = 0.5
TRACK_LOW_THRESH = 0.1
NEW_TRACK_THRESH = 0.6
TRACK_BUFFER = 30
MATCH_THRESH = 0.8
FUSE_SCORE = True

NEW, TRACKED, LOST, REMOVED = 0, 1, 2, 3


class KalmanFilterXYAH:
    # Constant-velocity Kalman filter over (cx, cy, aspect, height) and their velocities
    def __init__(self) -> None:
        self.motion = np.eye(8)
        for i in range(4):
            self.motion[i, 4 + i] = 1.0
        self.update_mat = np.eye(4, 8)
        self.w_pos = 1.0 / 20
        self.w_vel = 1.0 / 160

    def initiate(self, m: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        mean = np.r_[m, np.zeros(4)]
        h = m[3]
        std = [2 * self.w_pos * h, 2 * self.w_pos * h, 1e-2, 2 * self.w_pos * h,
               10 * self.w_vel * h, 10 * self.w_vel * h, 1e-5, 10 * self.w_vel * h]
        return mean, np.diag(np.square(std))

    def multi_predict(self, mean: np.ndarray, cov: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        h = mean[:, 3]
        ones = np.ones_like(h)
        std = np.r_[[self.w_pos * h, self.w_pos * h, 1e-2 * ones, self.w_pos * h,
                     self.w_vel * h, self.w_vel * h, 1e-5 * ones, self.w_vel * h]].T
        motion_cov = np.asarray([np.diag(s) for s in np.square(std)])
        mean = mean @ self.motion.T
        cov = np.einsum("ij,njk,lk->nil", self.motion, cov, self.motion) + motion_cov
        return mean, cov

    def update(self, mean: np.ndarray, cov: np.ndarray, m: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        h = mean[3]
        r = np.diag(np.square([self.w_pos * h, self.w_pos * h, 1e-1, self.w_pos * h]))
        proj_mean = self.update_mat @ mean
        proj_cov = self.update_mat @ cov @ self.update_mat.T + r
        gain = np.linalg.solve(proj_cov, (cov @ self.update_mat.T).T).T
        new_mean = mean + (m - proj_mean) @ gain.T
        new_cov = cov - gain @ proj_cov @ gain.T
        return new_mean, new_cov


class Track:
    def __init__(self, xyxy: np.ndarray, score: float, cls: int, idx: int) -> None:
        x1, y1, x2, y2 = xyxy
        self._tlwh = np.array([x1, y1, x2 - x1, y2 - y1], dtype=np.float64)
        self.score, self.cls, self.idx = score, cls, idx
        self.mean = self.cov = None
        self.track_id = 0
        self.state = NEW
        self.is_activated = False
        self.frame_id = self.start_frame = 0

    @property
    def tlwh(self) -> np.ndarray:
        if self.mean is None:
            return self._tlwh.copy()
        ret = self.mean[:4].copy()
        ret[2] *= ret[3]
        ret[:2] -= ret[2:] / 2
        return ret

    @property
    def xyxy(self) -> np.ndarray:
        ret = self.tlwh
        ret[2:] += ret[:2]
        return ret

    @staticmethod
    def xyah(tlwh: np.ndarray) -> np.ndarray:
        ret = tlwh.copy()
        ret[:2] += ret[2:] / 2
        ret[2] /= ret[3]
        return ret

    def take(self, det: "Track", frame_id: int, kf: KalmanFilterXYAH) -> None:
        # Shared body of ultralytics' update() and re_activate()
        self.mean, self.cov = kf.update(self.mean, self.cov, self.xyah(det.tlwh))
        self.state = TRACKED
        self.is_activated = True
        self.frame_id = frame_id
        self.score, self.cls, self.idx = det.score, det.cls, det.idx


def _iou_distance(a: list[Track], b: list[Track]) -> np.ndarray:
    if not a or not b:
        return np.zeros((len(a), len(b)))
    ba = np.asarray([t.xyxy for t in a])
    bb = np.asarray([t.xyxy for t in b])
    iw = (np.minimum(ba[:, None, 2], bb[:, 2]) - np.maximum(ba[:, None, 0], bb[:, 0])).clip(0)
    ih = (np.minimum(ba[:, None, 3], bb[:, 3]) - np.maximum(ba[:, None, 1], bb[:, 1])).clip(0)
    inter = iw * ih
    area_a = (ba[:, 2] - ba[:, 0]) * (ba[:, 3] - ba[:, 1])
    area_b = (bb[:, 2] - bb[:, 0]) * (bb[:, 3] - bb[:, 1])
    return 1 - inter / (area_a[:, None] + area_b - inter + 1e-7)


def _fuse(cost: np.ndarray, dets: list[Track]) -> np.ndarray:
    if cost.size == 0:
        return cost
    scores = np.array([d.score for d in dets])[None, :]
    return 1 - (1 - cost) * scores


def _assign(cost: np.ndarray, thresh: float) -> tuple[list[tuple[int, int]], list[int], list[int]]:
    if cost.size == 0:
        return [], list(range(cost.shape[0])), list(range(cost.shape[1]))
    _, x, y = lap.lapjv(cost, extend_cost=True, cost_limit=thresh)
    matches = [(i, int(j)) for i, j in enumerate(x) if j >= 0]
    return matches, list(np.where(x < 0)[0]), list(np.where(y < 0)[0])


def _joint(a: list[Track], b: list[Track]) -> list[Track]:
    seen = {t.track_id for t in a}
    return a + [t for t in b if t.track_id not in seen]


def _sub(a: list[Track], b: list[Track]) -> list[Track]:
    ids = {t.track_id for t in b}
    return [t for t in a if t.track_id not in ids]


class ByteTracker:
    def __init__(self, frame_rate: int = 30) -> None:
        self.kf = KalmanFilterXYAH()
        self.max_time_lost = int(frame_rate / 30.0 * TRACK_BUFFER)
        self.tracked: list[Track] = []
        self.lost: list[Track] = []
        self.removed: list[Track] = []
        self.frame_id = 0
        self._next_id = 0

    def _activate(self, t: Track) -> None:
        self._next_id += 1
        t.track_id = self._next_id
        t.mean, t.cov = self.kf.initiate(Track.xyah(t._tlwh))
        t.state = TRACKED
        t.is_activated = self.frame_id == 1
        t.frame_id = t.start_frame = self.frame_id

    def _predict(self, tracks: list[Track]) -> None:
        if not tracks:
            return
        mean = np.asarray([t.mean.copy() for t in tracks])
        cov = np.asarray([t.cov for t in tracks])
        for i, t in enumerate(tracks):
            if t.state != TRACKED:
                mean[i][7] = 0
        mean, cov = self.kf.multi_predict(mean, cov)
        for t, m, c in zip(tracks, mean, cov):
            t.mean, t.cov = m, c

    def update(self, boxes: np.ndarray, scores: np.ndarray, classes: np.ndarray) -> list[tuple[list[float], int, float, int, int]]:
        # boxes: (N, 4) xyxy. Returns [(xyxy, track_id, score, cls, det_index)] for activated tracks.
        self.frame_id += 1
        activated, refind, lost, removed = [], [], [], []
        idx = np.arange(len(scores))
        high = scores >= TRACK_HIGH_THRESH
        second = (scores > TRACK_LOW_THRESH) & (scores < TRACK_HIGH_THRESH)
        dets = [Track(boxes[i], float(scores[i]), int(classes[i]), int(i)) for i in idx[high]]
        dets_second = [Track(boxes[i], float(scores[i]), int(classes[i]), int(i)) for i in idx[second]]

        unconfirmed = [t for t in self.tracked if not t.is_activated]
        confirmed = [t for t in self.tracked if t.is_activated]
        pool = _joint(confirmed, self.lost)
        self._predict(pool)

        # First association: confident detections against tracked + lost tracks
        cost = _iou_distance(pool, dets)
        if FUSE_SCORE:
            cost = _fuse(cost, dets)
        matches, u_track, u_det = _assign(cost, MATCH_THRESH)
        for it, idet in matches:
            t = pool[it]
            (activated if t.state == TRACKED else refind).append(t)
            t.take(dets[idet], self.frame_id, self.kf)

        # Second association: low-score detections against still-unmatched tracked tracks
        r_tracked = [pool[i] for i in u_track if pool[i].state == TRACKED]
        matches, u_track, _ = _assign(_iou_distance(r_tracked, dets_second), 0.5)
        for it, idet in matches:
            t = r_tracked[it]
            (activated if t.state == TRACKED else refind).append(t)
            t.take(dets_second[idet], self.frame_id, self.kf)
        for it in u_track:
            t = r_tracked[it]
            if t.state != LOST:
                t.state = LOST
                lost.append(t)

        # Unconfirmed (one-frame-old) tracks get one more chance
        dets = [dets[i] for i in u_det]
        cost = _iou_distance(unconfirmed, dets)
        if FUSE_SCORE:
            cost = _fuse(cost, dets)
        matches, u_unconf, u_det = _assign(cost, 0.7)
        for it, idet in matches:
            unconfirmed[it].take(dets[idet], self.frame_id, self.kf)
            activated.append(unconfirmed[it])
        for it in u_unconf:
            unconfirmed[it].state = REMOVED
            removed.append(unconfirmed[it])

        # New tracks from confident leftovers
        for i in u_det:
            t = dets[i]
            if t.score < NEW_TRACK_THRESH:
                continue
            self._activate(t)
            activated.append(t)

        for t in self.lost:
            if self.frame_id - t.frame_id > self.max_time_lost:
                t.state = REMOVED
                removed.append(t)

        self.tracked = [t for t in self.tracked if t.state == TRACKED]
        self.tracked = _joint(self.tracked, activated)
        self.tracked = _joint(self.tracked, refind)
        self.lost = _sub(self.lost, self.tracked)
        self.lost.extend(lost)
        self.lost = _sub(self.lost, self.removed)
        self.tracked, self.lost = self._dedupe(self.tracked, self.lost)
        self.removed.extend(removed)
        self.removed = self.removed[-999:]
        return [(t.xyxy.tolist(), t.track_id, t.score, t.cls, t.idx) for t in self.tracked if t.is_activated]

    @staticmethod
    def _dedupe(a: list[Track], b: list[Track]) -> tuple[list[Track], list[Track]]:
        # A tracked and a lost track on the same spot: keep the older one
        dist = _iou_distance(a, b)
        dup_a, dup_b = set(), set()
        for p, q in zip(*np.where(dist < 0.15)):
            if a[p].frame_id - a[p].start_frame > b[q].frame_id - b[q].start_frame:
                dup_b.add(q)
            else:
                dup_a.add(p)
        return [t for i, t in enumerate(a) if i not in dup_a], [t for i, t in enumerate(b) if i not in dup_b]
