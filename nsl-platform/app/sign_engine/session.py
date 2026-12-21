import os
import time
from datetime import datetime
from functools import lru_cache
from pathlib import Path

import numpy as np

from app.sentence.lexicon import check_labels, display, kind_of
from app.sign_engine.config import load_config
from app.sign_engine.predictor import SignPredictor
from app.sign_engine.resample import resample_clip
from app.sign_engine.segmenter import SignSegmenter, accept_prediction

RAW_DIM = 291

# Diagnostics, off by default. In .env or the terminal:
#   SIGN_DEBUG=1        one line per recognised clip: frames, real frame rate, hands seen, model time, top 3
#   SIGN_SAVE_CLIPS=1   also save every clip (raw landmarks + timestamps) to nsl-platform/debug_clips/
DEBUG = os.getenv("SIGN_DEBUG", "") not in ("", "0", "false")
SAVE_CLIPS = os.getenv("SIGN_SAVE_CLIPS", "") not in ("", "0", "false")
CLIP_DIR = Path(__file__).resolve().parents[2] / "debug_clips"


@lru_cache(maxsize=1)
def get_engine():
    config = load_config()
    predictor = SignPredictor(config)
    predictor.predict(np.random.rand(40, RAW_DIM).astype(np.float32))   # warm-up
    unknown = check_labels(predictor.class_mapping)
    if unknown:
        print(f"sign engine: the sentence builder does not know these classes: {unknown}")
    return config, predictor


class SignSession:
    """One signer's recognition state. Messages sent back to the client:

    {"type": "prediction", "seq", "kind": "word"|"letter", "top3": [{label, conf, text}],
     "accepted", "word", "text", "note", "frames", "t0", "t1"}       one per clip, in signing order
    {"type": "sentence_end", "clips": n}                              after a long pause
    """

    def __init__(self):
        self.config, self.predictor = get_engine()
        self.segmenter = SignSegmenter(self.config)
        self.noise = self.config["recognition"].get("noise_confidence", 0.20)
        self.model_fps = float(self.config["recognition"].get("model_fps", 30))   # frame rate of the training videos
        self.seq = 0
        self._extractor = None          # only created if someone sends images (tools, fallback)

    def process_landmarks(self, features, seconds: float) -> list[dict]:
        try:
            vector = np.asarray(features, dtype=np.float32)
        except (TypeError, ValueError):
            return []
        if vector.shape != (RAW_DIM,) or not np.isfinite(vector).all():
            return []

        messages = [self._classify(clip) for clip in self.segmenter.update(vector, seconds)]
        messages = [m for m in messages if m]
        if self.segmenter.sentence_ended(seconds):
            messages.append({"type": "sentence_end", "clips": self.seq})
        return messages

    def _classify(self, clip):
        raw = clip["frames"]
        times = clip.get("times")
        frames = resample_clip(raw, times, self.model_fps) if times is not None else raw
        started = time.perf_counter()
        result = self.predictor.predict(frames)
        model_ms = (time.perf_counter() - started) * 1000
        if result is None:
            return None
        if DEBUG or SAVE_CLIPS:
            self._diagnose(raw, times, frames, result, model_ms)
        rec = self.config["recognition"]
        word, note = accept_prediction(result, rec["accept_confidence"], rec["min_margin"])
        top_label, top_score = result["top3"][0]
        self.seq += 1
        return {
            "type": "prediction",
            "seq": self.seq,
            "kind": kind_of(top_label),
            "top3": [
                {"label": name, "conf": round(score / 100, 3), "text": display(name)}
                for name, score in result["top3"]
            ],
            "accepted": word is not None,
            "noise": top_score / 100 < self.noise,
            "word": word,
            "text": display(top_label),
            "note": note,
            "frames": len(clip["frames"]),
            "t0": round(clip["t0"], 3),
            "t1": round(clip["t1"], 3),
        }

    def _diagnose(self, raw, times, frames, result, model_ms):
        duration = float(times[-1] - times[0]) if times is not None and len(times) > 1 else 0.0
        fps = (len(raw) - 1) / duration if duration > 0 else 0.0
        left = float(raw[:, 165:228].any(axis=1).mean())
        right = float(raw[:, 228:291].any(axis=1).mean())
        top = "  ".join(f"{display(name)} {score:.0f}%" for name, score in result["top3"])
        if DEBUG:
            print(f"[sign] clip {self.seq + 1}: {len(raw)} frames in {duration:.2f}s ({fps:.0f} fps) -> {len(frames)} "
                  f"| hands L {left:.0%} R {right:.0%} | model {model_ms:.0f} ms | {top}", flush=True)
        if SAVE_CLIPS:
            CLIP_DIR.mkdir(exist_ok=True)
            name = f"{datetime.now():%H%M%S_%f}_{self.seq + 1:03d}_{result['label']}.npz"
            np.savez_compressed(CLIP_DIR / name, frames=raw, times=times if times is not None else np.array([]),
                                top3=np.array([f"{n}:{s:.1f}" for n, s in result["top3"]]))

    # Fallback and test path: take a JPEG, extract landmarks on the server.
    def process_frame(self, jpeg: bytes, now: float | None = None) -> list[dict]:
        import cv2

        from app.sign_engine.extractor import LandmarkExtractor

        if self._extractor is None:
            self._extractor = LandmarkExtractor()
        frame = cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_COLOR)
        if frame is None:
            return []
        features, _, _ = self._extractor.extract(frame)
        return self.process_landmarks(features, time.monotonic() if now is None else now)

    def reset(self):
        self.segmenter.reset()

    def close(self):
        if self._extractor is not None:
            self._extractor.close()
