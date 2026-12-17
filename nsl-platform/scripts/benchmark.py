import time

import cv2

from app.sign_engine.session import SignSession

capture = cv2.VideoCapture(0)
session = SignSession()

print("Warming up, then measuring. Keep moving your hands in view for ~5 seconds...")
times = []
for i in range(160):
    ok, frame = capture.read()
    if not ok:
        break
    success, jpeg = cv2.imencode(".jpg", frame)
    data = jpeg.tobytes()

    start = time.perf_counter()
    session.process_frame(data)
    elapsed = (time.perf_counter() - start) * 1000

    if i >= 10:                      # skip the first frames (warm-up)
        times.append(elapsed)

session.close()
capture.release()

times.sort()
print(f"frames measured: {len(times)}")
print(f"average: {sum(times) / len(times):.1f} ms")
print(f"95th percentile: {times[int(len(times) * 0.95)]:.1f} ms")
print(f"slowest: {times[-1]:.1f} ms")
print("budget at 30 fps: 33.3 ms")