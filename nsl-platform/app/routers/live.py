from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.database import SessionLocal
from app.models import Meeting
from app.websocket import manager

router = APIRouter(tags=["live"])


@router.websocket("/ws/meetings/{meeting_id}")
async def meeting_socket(websocket: WebSocket, meeting_id: int):
    db = SessionLocal()
    try:
        exists = db.get(Meeting, meeting_id) is not None
    finally:
        db.close()

    if not exists:
        await websocket.close(code=4404)
        return

    await manager.connect(meeting_id, websocket)
    try:
        while True:
            await websocket.receive_text()   # viewers send nothing; this just notices disconnects
    except WebSocketDisconnect:
        manager.disconnect(meeting_id, websocket)