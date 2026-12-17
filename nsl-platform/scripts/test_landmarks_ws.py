import json
import sys
import time

import cv2
from websockets.sync.client import connect

from app.sign_engine.extractor import LandmarkExtractor

meeting_id = sys.argv[1] if len(sys.argv) > 1 else "1"
pin = sys.argv[2] if len(sys.argv) > 2 else "1234"
source = sys.argv[3] if len(sys.argv) > 3 else "0"      # a camera number, or a video file path
from_file = not source.isdigit()

URL = f"ws://127.0.0.1:8000/ws/meetings/{meeting_id}/sign?pin={pin}"


def drain(ws, wait):
    # print any messages the server has sent; stop when none arrive within `wait` seconds
    while True:
        try:
            print("server:", ws.recv(timeout=wait))
        except TimeoutError:
            return


capture = cv2.VideoCapture(source if from_file else int(source))
fps = capture.get(cv2.CAP_PROP_FPS) or 30
extractor = LandmarkExtractor()

with connect(URL, max_size=None) as ws:
    print("server:", ws.recv())               # should be {"type": "ready"}
    print("sign something; press q in the window to stop")

    index = 0
    last_ms = 0.0
    try:
        while True:
            ok, frame = capture.read()
            if not ok:
                break

            features, _, _ = extractor.extract(frame)
            last_ms = (index / fps * 1000) if from_file else time.perf_counter() * 1000
            ws.send(json.dumps({"t": last_ms, "f": features.tolist()}))
            index += 1

            drain(ws, 0.001)

            cv2.imshow("sender", frame)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break

        # hands-down frames so the last sign gets a pause and finishes
        for _ in range(20):
            last_ms += 1000 / fps
            ws.send(json.dumps({"t": last_ms, "f": [0.0] * 291}))
        drain(ws, 1.0)
    finally:
        extractor.close()
        capture.release()
        cv2.destroyAllWindows()