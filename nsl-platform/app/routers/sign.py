import json

from fastapi import APIRouter, WebSocket
from fastapi.concurrency import run_in_threadpool

from app.database import SessionLocal
from app.models import Meeting
from app.security import check_pin
from app.sign_engine.session import SignSession

router = APIRouter(tags=["sign"])


@router.websocket("/ws/meetings/{meeting_id}/sign")
async def sign_socket(websocket: WebSocket, meeting_id: int, pin: str = ""):
    await websocket.accept()

    db = SessionLocal()
    try:
        meeting = db.get(Meeting, meeting_id)
        if meeting is None:
            code = 4404
        elif not check_pin(pin, meeting.pin_hash):
            code = 4401
        elif meeting.status != "live":
            code = 4409
        else:
            code = None
    finally:
        db.close()

    if code is not None:
        await websocket.close(code=code)
        return

    session = await run_in_threadpool(SignSession)
    await websocket.send_json({"type": "ready"})

    try:
        while True:
            event = await websocket.receive()
            if event["type"] == "websocket.disconnect":
                break

            if event.get("bytes"):
                result = await run_in_threadpool(session.process_frame, event["bytes"])
                if result:
                    await websocket.send_json(result)
            elif event.get("text"):
                try:
                    command = json.loads(event["text"])
                except ValueError:
                    continue
                if command.get("type") == "reset":
                    session.reset()
    finally:
        session.close()