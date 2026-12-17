import time
from functools import lru_cache

import cv2
import numpy as np

from app.sign_engine.config import load_config
from app.sign_engine.extractor import LandmarkExtractor
from app.sign_engine.predictor import SignPredictor
from app.sign_engine.segmenter import SignSegmenter, accept_prediction


@lru_cache(maxsize=1)
def get_engine():
    config = load_config()
    return config, SignPredictor(config)


class SignSession:
    def __init__(self):
        self.config, self.predictor = get_engine()
        self.extractor = LandmarkExtractor()
        self.segmenter = SignSegmenter(self.config)

    def process_frame(self, jpeg: bytes, now: float | None = None) -> dict | None:
        frame = cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_COLOR)
        if frame is None:
            return None

        features, _, _ = self.extractor.extract(frame)
        clip = self.segmenter.update(features, time.monotonic() if now is None else now)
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

    def reset(self):
        self.segmenter.reset()

    def close(self):
        self.extractor.close()