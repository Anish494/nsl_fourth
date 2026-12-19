import itertools
import json

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import rag
from app.compose import compose
from app.database import get_db
from app.models import Meeting, Message, Participant, utcnow
from app.routers.meetings import ensure_live, ensure_not_published, get_meeting_or_404, require_moderator
from app.schemas import ComposeOut, ComposeRequest, MessageCreate, MessageOut, MessageUpdate
from app.websocket import manager

router = APIRouter(prefix="/meetings/{meeting_id}/messages", tags=["messages"])

# Messages of meetings with recording off are shared live but never stored; they get negative ids
_transient_ids = itertools.count(-1, -1)


def speaker_name(db: Session, speaker_id: int | None) -> str:
    if speaker_id is not None:
        person = db.get(Participant, speaker_id)
        if person is not None:
            return person.name
    return "Unknown speaker"


def message_out(db: Session, message: Message) -> MessageOut:
    words = json.loads(message.raw_words) if message.raw_words else None
    return MessageOut(
        id=message.id,
        meeting_id=message.meeting_id,
        speaker_id=message.speaker_id,
        speaker_name=speaker_name(db, message.speaker_id),
        text=message.text,
        source=message.source,
        assigned_by=message.assigned_by,
        raw_words=words,
        client_id=message.client_id,
        edited=message.edited,
        removed=message.removed,
        created_at=message.created_at,
    )


@router.post("", response_model=MessageOut, status_code=201)
async def add_message(
    data: MessageCreate,
    response: Response,
    background: BackgroundTasks,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    ensure_live(meeting)

    # A retry after a dropped connection returns the message that was already stored
    if data.client_id:
        existing = db.scalar(
            select(Message).where(Message.meeting_id == meeting.id, Message.client_id == data.client_id)
        )
        if existing is not None:
            response.status_code = 200
            return message_out(db, existing)

    raw_words = json.dumps(data.raw_words, ensure_ascii=False) if data.raw_words else None

    if not meeting.recording:
        out = MessageOut(
            id=next(_transient_ids), meeting_id=meeting.id, speaker_id=meeting.current_speaker_id,
            speaker_name=speaker_name(db, meeting.current_speaker_id), text=data.text, source=data.source,
            assigned_by="moderator", raw_words=data.raw_words, client_id=data.client_id, created_at=utcnow(),
        )
        await manager.broadcast(meeting.id, {"type": "message", **out.model_dump(mode="json")})
        return out

    message = Message(
        meeting_id=meeting.id,
        speaker_id=meeting.current_speaker_id,
        text=data.text,
        source=data.source,
        assigned_by="moderator",
        raw_words=raw_words,
        client_id=data.client_id,
    )
    db.add(message)
    meeting.transcript_version += 1
    db.commit()
    db.refresh(message)

    out = message_out(db, message)
    background.add_task(rag.index_message, out)
    await manager.broadcast(meeting.id, {"type": "message", **out.model_dump(mode="json")})
    return out


@router.post("/compose", response_model=ComposeOut)
def compose_sentence(
    data: ComposeRequest,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    ensure_live(meeting)

    names = {
        p.id: p.name
        for p in db.scalars(select(Participant).where(Participant.meeting_id == meeting.id))
    }
    speaker = names.get(meeting.current_speaker_id)

    rows = db.scalars(
        select(Message)
        .where(Message.meeting_id == meeting.id, Message.removed.is_(False))
        .order_by(Message.id.desc())
        .limit(12)
    ).all()
    rows.reverse()  # oldest first
    recent = [f"{names.get(m.speaker_id, 'Unknown speaker')} ({m.source}): {m.text}" for m in rows]

    return compose(data.words, speaker, recent)


@router.get("", response_model=list[MessageOut])
def list_messages(meeting_id: int, db: Session = Depends(get_db)):
    get_meeting_or_404(db, meeting_id)
    rows = db.scalars(
        select(Message).where(Message.meeting_id == meeting_id).order_by(Message.id)
    ).all()
    return [message_out(db, m) for m in rows]


def get_message_or_404(db: Session, meeting_id: int, message_id: int) -> Message:
    message = db.get(Message, message_id)
    if message is None or message.meeting_id != meeting_id or message.removed:
        raise HTTPException(404, "That message no longer exists.")
    return message


@router.patch("/{message_id}", response_model=MessageOut)
async def edit_message(
    message_id: int,
    data: MessageUpdate,
    background: BackgroundTasks,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    ensure_not_published(meeting)
    changing_speaker = "speaker_id" in data.model_fields_set
    if data.text is None and not changing_speaker:
        raise HTTPException(400, "Nothing to change")

    message = get_message_or_404(db, meeting.id, message_id)

    if data.text is not None and data.text != message.text:
        message.text = data.text
        message.edited = True

    if changing_speaker:
        if data.speaker_id is not None:
            person = db.get(Participant, data.speaker_id)
            if person is None or person.meeting_id != meeting.id:
                raise HTTPException(400, "That participant is not in this meeting")
        message.speaker_id = data.speaker_id

    meeting.transcript_version += 1
    db.commit()
    out = message_out(db, message)
    background.add_task(rag.index_message, out)
    await manager.broadcast(meeting.id, {"type": "message_updated", **out.model_dump(mode="json")})
    return out


@router.delete("/{message_id}", response_model=MessageOut)
async def delete_message(
    message_id: int,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    """Soft delete: the message stays as a 'message removed' placeholder, and leaves summaries and the AI."""
    ensure_not_published(meeting)
    message = get_message_or_404(db, meeting.id, message_id)
    message.removed = True
    message.text = ""
    meeting.transcript_version += 1
    db.commit()
    rag.remove_message(message_id)
    out = message_out(db, message)
    await manager.broadcast(meeting.id, {"type": "message_updated", **out.model_dump(mode="json")})
    return out
