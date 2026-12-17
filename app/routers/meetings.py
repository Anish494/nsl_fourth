from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from app.websocket import manager

from app.database import get_db
from app.models import Meeting, Participant, Message, utcnow
from app.schemas import (
    MeetingCreate,
    MeetingOut,
    ParticipantCreate,
    ParticipantOut,
    SpeakerSet,
)
from app.security import check_pin, hash_pin

router = APIRouter(prefix="/meetings", tags=["meetings"])


def meeting_out(db: Session, meeting: Meeting) -> MeetingOut:
    people = db.scalars(
        select(Participant).where(Participant.meeting_id == meeting.id)
    ).all()
    return MeetingOut(
        id=meeting.id,
        title=meeting.title,
        status=meeting.status,
        current_speaker_id=meeting.current_speaker_id,
        created_at=meeting.created_at,
        participants=[ParticipantOut.model_validate(p) for p in people],
    )


def require_moderator(
    meeting_id: int,
    x_moderator_pin: str = Header(),
    db: Session = Depends(get_db),
) -> Meeting:
    meeting = db.get(Meeting, meeting_id)
    if meeting is None:
        raise HTTPException(404, "Meeting not found")
    if not check_pin(x_moderator_pin, meeting.pin_hash):
        raise HTTPException(401, "Wrong moderator PIN")
    if meeting.status != "live":
        raise HTTPException(409, "Meeting is already published")
    return meeting


@router.post("", response_model=MeetingOut, status_code=201)
def create_meeting(data: MeetingCreate, db: Session = Depends(get_db)):
    meeting = Meeting(title=data.title, pin_hash=hash_pin(data.pin))
    db.add(meeting)
    db.commit()
    db.refresh(meeting)
    return meeting_out(db, meeting)


@router.get("/{meeting_id}", response_model=MeetingOut)
def get_meeting(meeting_id: int, db: Session = Depends(get_db)):
    meeting = db.get(Meeting, meeting_id)
    if meeting is None:
        raise HTTPException(404, "Meeting not found")
    return meeting_out(db, meeting)


@router.post("/{meeting_id}/participants", response_model=ParticipantOut, status_code=201)
async def add_participant(
    data: ParticipantCreate,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    person = Participant(meeting_id=meeting.id, name=data.name)
    db.add(person)
    db.commit()
    db.refresh(person)
    await manager.broadcast(
        meeting.id, {"type": "participant_added", "id": person.id, "name": person.name}
    )
    return person


@router.put("/{meeting_id}/speaker", response_model=MeetingOut)
async def set_speaker(
    data: SpeakerSet,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    name = "Unknown speaker"
    if data.participant_id is not None:
        person = db.get(Participant, data.participant_id)
        if person is None or person.meeting_id != meeting.id:
            raise HTTPException(400, "That participant is not in this meeting")
        name = person.name

    meeting.current_speaker_id = data.participant_id
    db.commit()
    await manager.broadcast(
        meeting.id,
        {"type": "speaker_changed", "speaker_id": data.participant_id, "speaker_name": name},
    )
    return meeting_out(db, meeting)


@router.post("/{meeting_id}/publish", response_model=MeetingOut)
async def publish_meeting(
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    count = db.scalar(
        select(func.count()).select_from(Message).where(Message.meeting_id == meeting.id)
    )
    if not count:
        raise HTTPException(400, "Cannot publish a meeting with no messages")

    meeting.status = "published"
    meeting.published_at = utcnow()
    db.commit()

    await manager.broadcast(meeting.id, {"type": "meeting_published"})
    return meeting_out(db, meeting)



@router.put("/{meeting_id}/participants/{participant_id}", response_model=ParticipantOut)
async def rename_participant(
    participant_id: int,
    data: ParticipantCreate,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    person = db.get(Participant, participant_id)
    if person is None or person.meeting_id != meeting.id:
        raise HTTPException(404, "Participant not found")

    person.name = data.name
    db.commit()
    await manager.broadcast(
        meeting.id, {"type": "participant_renamed", "id": person.id, "name": person.name}
    )
    return person