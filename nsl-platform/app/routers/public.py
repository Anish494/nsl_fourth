import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Meeting, Message, Participant
from app.routers.meetings import message_count
from app.routers.messages import message_out
from app.schemas import PublicMeetingDetail, PublicMeetingOut

router = APIRouter(prefix="/public/meetings", tags=["public"])


def public_out(db: Session, m: Meeting) -> dict:
    people = db.scalar(
        select(func.count()).select_from(Participant)
        .where(Participant.meeting_id == m.id, Participant.status.in_(("admitted", "removed")))
    ) or 0
    return dict(
        id=m.id, code=m.code, title=m.title, description=m.description, topic=m.topic,
        host_name=m.host_name, created_at=m.created_at, ended_at=m.ended_at, published_at=m.published_at,
        message_count=message_count(db, m.id), participant_count=people,
        has_summary=bool(json.loads(m.summaries or "{}")),
    )


@router.get("", response_model=list[PublicMeetingOut])
def list_published(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Meeting).where(Meeting.published.is_(True)).order_by(Meeting.published_at.desc())
    ).all()
    return [PublicMeetingOut(**public_out(db, m)) for m in rows]


@router.get("/{meeting_id}", response_model=PublicMeetingDetail)
def read_published(meeting_id: int, db: Session = Depends(get_db)):
    meeting = db.get(Meeting, meeting_id)
    if meeting is None or not meeting.published:
        raise HTTPException(404, "Meeting not found")

    rows = db.scalars(
        select(Message).where(Message.meeting_id == meeting_id).order_by(Message.id)
    ).all()
    return PublicMeetingDetail(
        **public_out(db, meeting),
        summaries=json.loads(meeting.summaries or "{}"),
        messages=[message_out(db, m) for m in rows],
    )
