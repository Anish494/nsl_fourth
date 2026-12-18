from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
import json
from app.database import get_db
from app.models import Meeting, Message, Participant
from app.routers.meetings import require_moderator
from app.compose import compose
from app.schemas import ComposeOut, ComposeRequest, MessageCreate, MessageOut, MessageUpdate
from app.websocket import manager

router = APIRouter(prefix="/meetings/{meeting_id}/messages", tags=["messages"])


def message_out(db: Session, message: Message) -> MessageOut:
    name = "Unknown speaker"
    if message.speaker_id is not None:
        person = db.get(Participant, message.speaker_id)
        if person is not None:
            name = person.name
    words = json.loads(message.raw_words) if message.raw_words else None
    return MessageOut(
        id=message.id,
        meeting_id=message.meeting_id,
        speaker_id=message.speaker_id,
        speaker_name=name,
        text=message.text,
        source=message.source,
        assigned_by=message.assigned_by,
        raw_words=words,
        created_at=message.created_at,
    )


@router.post("", response_model=MessageOut, status_code=201)
async def add_message(
    data: MessageCreate,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    message = Message(
        meeting_id=meeting.id,
        speaker_id=meeting.current_speaker_id,
        text=data.text,
        source=data.source,
        assigned_by="moderator",
        raw_words=json.dumps(data.raw_words, ensure_ascii=False) if data.raw_words else None,

    )
    db.add(message)
    db.commit()
    db.refresh(message)

    out = message_out(db, message)
    await manager.broadcast(meeting.id, {"type": "message", **out.model_dump(mode="json")})
    return out

@router.post("/compose", response_model=ComposeOut)
def compose_sentence(
    data: ComposeRequest,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    if meeting.status != "live":
        raise HTTPException(409, "Meeting is already published")

    names = {
        p.id: p.name
        for p in db.scalars(select(Participant).where(Participant.meeting_id == meeting.id))
    }
    speaker = names.get(meeting.current_speaker_id)

    rows = db.scalars(
        select(Message).where(Message.meeting_id == meeting.id).order_by(Message.id.desc()).limit(12)
    ).all()
    rows.reverse()  # oldest first
    recent = [f"{names.get(m.speaker_id, 'Unknown speaker')} ({m.source}): {m.text}" for m in rows]

    return compose(data.words, speaker, recent)



@router.get("", response_model=list[MessageOut])
def list_messages(meeting_id: int, db: Session = Depends(get_db)):
    if db.get(Meeting, meeting_id) is None:
        raise HTTPException(404, "Meeting not found")
    rows = db.scalars(
        select(Message).where(Message.meeting_id == meeting_id).order_by(Message.id)
    ).all()
    return [message_out(db, m) for m in rows]


def get_message_or_404(db: Session, meeting_id: int, message_id: int) -> Message:
    message = db.get(Message, message_id)
    if message is None or message.meeting_id != meeting_id:
        raise HTTPException(404, "Message not found")
    return message


@router.patch("/{message_id}", response_model=MessageOut)
async def edit_message(
    message_id: int,
    data: MessageUpdate,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    changing_speaker = "speaker_id" in data.model_fields_set
    if data.text is None and not changing_speaker:
        raise HTTPException(400, "Nothing to change")

    message = get_message_or_404(db, meeting.id, message_id)

    if data.text is not None:
        message.text = data.text

    if changing_speaker:
        if data.speaker_id is not None:
            person = db.get(Participant, data.speaker_id)
            if person is None or person.meeting_id != meeting.id:
                raise HTTPException(400, "That participant is not in this meeting")
        message.speaker_id = data.speaker_id

    db.commit()
    out = message_out(db, message)
    await manager.broadcast(meeting.id, {"type": "message_updated", **out.model_dump(mode="json")})
    return out


@router.delete("/{message_id}", status_code=204)
async def delete_message(
    message_id: int,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    message = get_message_or_404(db, meeting.id, message_id)
    db.delete(message)
    db.commit()
    await manager.broadcast(meeting.id, {"type": "message_deleted", "id": message_id})