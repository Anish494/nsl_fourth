import json

from fastapi import APIRouter, WebSocket
from fastapi.concurrency import run_in_threadpool

from app.accounts import user_for_token
from app.database import SessionLocal
from app.models import Meeting
from app.routers.meetings import caller_for
from app.sign_engine.session import SignSession

router = APIRouter(tags=["sign"])


@router.websocket("/ws/meetings/{meeting_id}/sign")
async def sign_socket(websocket: WebSocket, meeting_id: int, pin: str = "", token: str = ""):
    """Allowed with the moderator PIN, or a session token (?token=) of a member of the meeting."""
    await websocket.accept()

    db = SessionLocal()
    try:
        meeting = db.get(Meeting, meeting_id)
        caller = caller_for(db, meeting, pin, user_for_token(db, token)) if meeting is not None else None
        if meeting is None:
            code = 4404
        elif not caller.moderator and caller.me is None:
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

    session = SignSession()
    await websocket.send_json({"type": "ready"})

    try:
        while True:
            event = await websocket.receive()
            if event["type"] == "websocket.disconnect":
                break

            text = event.get("text")
            if not text:
                continue
            try:
                data = json.loads(text)
            except ValueError:
                continue
            if not isinstance(data, dict):
                continue

            if data.get("type") == "reset":
                session.reset()
                continue

            seconds = data.get("t")
            if not isinstance(seconds, (int, float)) or "f" not in data:
                continue

            # One message per finished clip (in signing order), plus "sentence_end" after a long pause
            for message in await run_in_threadpool(session.process_landmarks, data["f"], seconds / 1000):
                await websocket.send_json(message)
    finally:
        session.close()

