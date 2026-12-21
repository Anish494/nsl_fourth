import time
from functools import lru_cache

import numpy as np

from app.sentence.lexicon import check_labels, display, kind_of
from app.sign_engine.config import load_config
from app.sign_engine.predictor import SignPredictor
from app.sign_engine.segmenter import SignSegmenter, accept_prediction

RAW_DIM = 291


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
        result = self.predictor.predict(clip["frames"])
        if result is None:
            return None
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
