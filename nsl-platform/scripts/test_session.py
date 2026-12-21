"""Try the sign model with a webcam or a video file, no server needed.

    python -m scripts.test_session            webcam 0
    python -m scripts.test_session 1          another webcam
    python -m scripts.test_session clip.mp4   a video file
Press q in the window to quit.
"""

import sys
import time

import cv2

from app.sign_engine.session import SignSession

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")            # Nepali in the Windows terminal

arg = sys.argv[1] if len(sys.argv) > 1 else "0"
from_file = not arg.isdigit()

print("loading model...")                               # load first: a camera left waiting can stop sending frames
session = SignSession()


def open_camera(index):
    """Windows: DirectShow first (the default Media Foundation backend often fails with -1072875772)."""
    backends = [cv2.CAP_DSHOW, cv2.CAP_MSMF, cv2.CAP_ANY] if sys.platform == "win32" else [cv2.CAP_ANY]
    for backend in backends:
        cap = cv2.VideoCapture(index, backend)
        for _ in range(20):                             # some cameras need a moment to start
            ok, _frame = cap.read()
            if ok:
                return cap
            time.sleep(0.1)
        cap.release()
    return None


capture = cv2.VideoCapture(arg) if from_file else open_camera(int(arg))
if capture is None or not capture.isOpened():
    session.close()
    sys.exit("Could not get frames from the camera. Close other apps using it (browser, Zoom, Teams, Camera app),\n"
             "check Windows Settings > Privacy & security > Camera > 'Let desktop apps access your camera',\n"
             "or try another camera number: python -m scripts.test_session 1")
fps = capture.get(cv2.CAP_PROP_FPS) or 30
print("ready. sign something; press q in the window to quit")

index = 0
try:
    while True:
        ok, frame = capture.read()
        if not ok:
            if from_file:
                break
            print("camera stopped sending frames")
            break

        success, jpeg = cv2.imencode(".jpg", frame)
        now = index / fps if from_file else None
        result = session.process_frame(jpeg.tobytes(), now)
        index += 1

        if result:
            print(result)

        cv2.imshow("test", frame)
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break
finally:
    session.close()
    capture.release()
    cv2.destroyAllWindows()
