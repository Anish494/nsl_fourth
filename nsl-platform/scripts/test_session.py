import sys

import cv2

from app.sign_engine.session import SignSession

arg = sys.argv[1] if len(sys.argv) > 1 else "0"
from_file = not arg.isdigit()
capture = cv2.VideoCapture(arg if from_file else int(arg))
fps = capture.get(cv2.CAP_PROP_FPS) or 30

print("loading model...")
session = SignSession()
print("ready. sign something; press q in the window to quit")

index = 0
try:
    while True:
        ok, frame = capture.read()
        if not ok:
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