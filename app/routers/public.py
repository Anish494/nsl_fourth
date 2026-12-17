from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Meeting, Message
from app.routers.messages import message_out
from app.schemas import PublicMeetingDetail, PublicMeetingOut

router = APIRouter(prefix="/public/meetings", tags=["public"])


@router.get("", response_model=list[PublicMeetingOut])
def list_published(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Meeting)
        .where(Meeting.status == "published")
        .order_by(Meeting.published_at.desc())
    ).all()
    return [
        PublicMeetingOut(id=m.id, title=m.title, published_at=m.published_at) for m in rows
    ]


@router.get("/{meeting_id}", response_model=PublicMeetingDetail)
def read_published(meeting_id: int, db: Session = Depends(get_db)):
    meeting = db.get(Meeting, meeting_id)
    if meeting is None or meeting.status != "published":
        raise HTTPException(404, "Meeting not found")

    rows = db.scalars(
        select(Message).where(Message.meeting_id == meeting_id).order_by(Message.id)
    ).all()
    return PublicMeetingDetail(
        id=meeting.id,
        title=meeting.title,
        published_at=meeting.published_at,
        summary=meeting.summary,
        messages=[message_out(db, m) for m in rows],
    )