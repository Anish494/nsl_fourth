import time
from functools import lru_cache

import numpy as np

from app.sign_engine.config import load_config
from app.sign_engine.predictor import SignPredictor
from app.sign_engine.segmenter import SignSegmenter, accept_prediction

RAW_DIM = 291


@lru_cache(maxsize=1)
def get_engine():
    config = load_config()
    predictor = SignPredictor(config)
    predictor.predict(np.random.rand(40, RAW_DIM).astype(np.float32))   # warm-up
    return config, predictor


class SignSession:
    def __init__(self):
        self.config, self.predictor = get_engine()
        self.segmenter = SignSegmenter(self.config)
        self._extractor = None          # only created if someone sends images (tools, fallback)

    def process_landmarks(self, features, seconds: float) -> dict | None:
        try:
            vector = np.asarray(features, dtype=np.float32)
        except (TypeError, ValueError):
            return None
        if vector.shape != (RAW_DIM,) or not np.isfinite(vector).all():
            return None

        clip = self.segmenter.update(vector, seconds)
        if clip is None:
            return None

        result = self.predictor.predict(clip)
        rec = self.config["recognition"]
        word, note = accept_prediction(result, rec["accept_confidence"], rec["min_margin"])

        return {
            "type": "prediction",
            "top3": [
                {"label": name, "conf": round(score / 100, 3)}
                for name, score in (result["top3"] if result else [])
            ],
            "accepted": word is not None,
            "word": word,
            "note": note,
            "frames": len(clip),
        }

    # Fallback and test path: take a JPEG, extract landmarks on the server.
    def process_frame(self, jpeg: bytes, now: float | None = None) -> dict | None:
        import cv2

        from app.sign_engine.extractor import LandmarkExtractor

        if self._extractor is None:
            self._extractor = LandmarkExtractor()
        frame = cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_COLOR)
        if frame is None:
            return None
        features, _, _ = self._extractor.extract(frame)
        return self.process_landmarks(features, time.monotonic() if now is None else now)

    def reset(self):
        self.segmenter.reset()

    def close(self):
        if self._extractor is not None:
            self._extractor.close()