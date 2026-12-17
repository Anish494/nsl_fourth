from fastapi import WebSocket


class ConnectionManager:
    def __init__(self):
        self.rooms: dict[int, set[WebSocket]] = {}

    async def connect(self, meeting_id: int, websocket: WebSocket):
        await websocket.accept()
        self.rooms.setdefault(meeting_id, set()).add(websocket)

    def disconnect(self, meeting_id: int, websocket: WebSocket):
        room = self.rooms.get(meeting_id)
        if room is not None:
            room.discard(websocket)
            if not room:
                del self.rooms[meeting_id]

    async def broadcast(self, meeting_id: int, data: dict):
        for websocket in list(self.rooms.get(meeting_id, ())):
            try:
                await websocket.send_json(data)
            except Exception:
                self.disconnect(meeting_id, websocket)


manager = ConnectionManager()