import asyncio
import sys

import cv2
import websockets

meeting_id = sys.argv[1] if len(sys.argv) > 1 else "1"
pin = sys.argv[2] if len(sys.argv) > 2 else "1234"
URL = f"ws://127.0.0.1:8000/ws/meetings/{meeting_id}/sign?pin={pin}"


async def main():
    capture = cv2.VideoCapture(0)
    async with websockets.connect(URL, max_size=None) as ws:
        print("server:", await ws.recv())          # should be {"type": "ready"}

        async def receiver():
            async for message in ws:
                print("server:", message)

        task = asyncio.create_task(receiver())
        try:
            while True:
                ok, frame = capture.read()
                if not ok:
                    break
                success, jpeg = cv2.imencode(".jpg", frame)
                await ws.send(jpeg.tobytes())
                await asyncio.sleep(0.001)         # let the receiver run

                cv2.imshow("sender", frame)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break
        finally:
            task.cancel()
            capture.release()
            cv2.destroyAllWindows()


asyncio.run(main())