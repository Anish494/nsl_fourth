"""Room codes (SKT-1234) and the waiting room.

Joining by code adds a participant. With the waiting room on, the participant starts as 'waiting' and the
joiner gets a secret request id to poll or cancel with; a moderator admits or denies them in meetings.py.
Joiners don't get the moderator PIN, so they can follow the meeting but not post (PIN-only posting).
"""
import secrets

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import notify
from app.accounts import current_user
from app.database import get_db
from app.models import Meeting, Participant, User
from app.routers.meetings import caller_for, meeting_out
from app.schemas import JoinOut, JoinRequest, JoinStatus, MeetingOut
from app.websocket import manager

router = APIRouter(tags=["rooms"])


def meeting_by_code(db: Session, code: str) -> Meeting:
    meeting = db.scalar(select(Meeting).where(Meeting.code == code.strip().upper()))
    if meeting is None:
        raise HTTPException(404, "We couldn't find that room. Check the code and try again.")
    return meeting


@router.get("/rooms/{code}", response_model=MeetingOut)
def find_room(
    code: str,
    x_moderator_pin: str | None = Header(default=None),
    user: User | None = Depends(current_user),
    db: Session = Depends(get_db),
):
    meeting = meeting_by_code(db, code)
    return meeting_out(db, meeting, caller=caller_for(db, meeting, x_moderator_pin, user))


@router.post("/rooms/{code}/join", response_model=JoinOut)
async def join_room(
    code: str,
    data: JoinRequest,
    user: User | None = Depends(current_user),
    db: Session = Depends(get_db),
):
    meeting = meeting_by_code(db, code)
    if meeting.status != "live":
        raise HTTPException(404, "This meeting has ended.")

    def admitted(person: Participant) -> JoinOut:
        return JoinOut(status="admitted", meeting_id=meeting.id, code=meeting.code, title=meeting.title,
                       host_name=meeting.host_name, participant_id=person.id)

    # A signed-in user who is already in the meeting (the host, or someone admitted before) goes straight in
    if user is not None:
        existing = caller_for(db, meeting, None, user).me
        if existing is not None:
            return admitted(existing)

    # The owner skips the waiting room of their own meeting
    waiting = meeting.waiting_room and not (user is not None and meeting.owner_id == user.id)
    person = Participant(
        meeting_id=meeting.id,
        user_id=user.id if user else None,
        name=data.name,
        mode=data.mode,
        status="waiting" if waiting else "admitted",
        detail="via room code",
        join_key=secrets.token_urlsafe(24) if waiting else None,
    )
    db.add(person)
    # Tell the host and moderators (the ones in the room see it live; this is for everyone else)
    notify.to_users(db, notify.members(db, meeting, moderators_only=True), meeting, "join", data.name,
                    status="waiting" if waiting else "admitted", exclude=user.id if user else None)
    db.commit()
    db.refresh(person)

    if waiting:
        await manager.broadcast(meeting.id, {"type": "join_requested", "id": person.id, "name": person.name})
    else:
        await manager.broadcast(meeting.id, {"type": "participant_added", "id": person.id, "name": person.name})

    return JoinOut(
        status="waiting" if waiting else "admitted",
        meeting_id=meeting.id,
        code=meeting.code,
        title=meeting.title,
        host_name=meeting.host_name,
        participant_id=person.id,
        request_id=person.join_key,
    )


def request_or_none(db: Session, request_id: str) -> Participant | None:
    return db.scalar(select(Participant).where(Participant.join_key == request_id))


@router.get("/join-requests/{request_id}", response_model=JoinStatus)
def poll_join(request_id: str, db: Session = Depends(get_db)):
    person = request_or_none(db, request_id)
    if person is None:
        return JoinStatus(status="cancelled")
    meeting = db.get(Meeting, person.meeting_id)
    status = person.status if person.status in ("waiting", "admitted", "denied") else "denied"
    return JoinStatus(status=status, code=meeting.code if meeting else None)


@router.delete("/join-requests/{request_id}", status_code=204)
async def cancel_join(request_id: str, db: Session = Depends(get_db)):
    person = request_or_none(db, request_id)
    if person is None or person.status != "waiting":
        return
    meeting_id = person.meeting_id
    db.delete(person)
    db.commit()
    await manager.broadcast(meeting_id, {"type": "join_cancelled", "id": person.id})
