"""The signed-in user's notifications, and answering invitations.

Accepting an invitation puts the user on the meeting's participant list (admitted). It does not enter the
live room; joining is a separate step with the room code. Declining hides the invitation; restore undoes that.
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from app.accounts import require_user
from app.database import get_db
from app.models import Meeting, Notification, Participant, User
from app.schemas import InviteResponse, NotificationOut
from app.websocket import manager

router = APIRouter(prefix="/notifications", tags=["notifications"])

# A participant's mode starts from the account's preference; they can still choose another when joining
MODE_FOR_ROLE = {"Signer": "sign", "Hearing": "speech", "Interpreter": "typed"}


def mine(user: User):
    """Addressed to this user, by id or (for invitations) by email."""
    return or_(Notification.user_id == user.id, Notification.email == user.email)


def out(n: Notification, meeting: Meeting) -> NotificationOut:
    return NotificationOut(
        id=n.id, kind=n.kind, actor=n.actor, status=n.status, role=n.role, read=n.read,
        meeting_id=meeting.id, meeting_title=meeting.title, meeting_code=meeting.code,
        meeting_status=meeting.status, created_at=n.created_at,
    )


def get_mine_or_404(db: Session, user: User, notification_id: int) -> Notification:
    n = db.scalar(select(Notification).where(Notification.id == notification_id, mine(user)))
    if n is None:
        raise HTTPException(404, "That notification is no longer available.")
    return n


@router.get("", response_model=list[NotificationOut])
def list_notifications(user: User = Depends(require_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Notification, Meeting)
        .join(Meeting, Meeting.id == Notification.meeting_id)
        .where(mine(user), Notification.status != "declined")
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(100)
    ).all()
    return [out(n, m) for n, m in rows]


@router.post("/read-all", status_code=204)
def read_all(user: User = Depends(require_user), db: Session = Depends(get_db)):
    db.execute(update(Notification).where(mine(user)).values(read=True))
    db.commit()


@router.post("/{notification_id}/read", status_code=204)
def read_one(notification_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)):
    get_mine_or_404(db, user, notification_id).read = True
    db.commit()


@router.post("/{notification_id}/respond", response_model=NotificationOut | None)
async def respond(
    notification_id: int,
    data: InviteResponse,
    user: User = Depends(require_user),
    db: Session = Depends(get_db),
):
    n = get_mine_or_404(db, user, notification_id)
    if n.kind != "invite" or n.status != "pending":
        raise HTTPException(409, "That invitation was already answered.")
    meeting = db.get(Meeting, n.meeting_id)
    n.read = True
    if not data.accept:
        n.status = "declined"
        db.commit()
        return None

    # Reuse an earlier row for this user (e.g. a denied join request) rather than adding a second one
    person = db.scalar(select(Participant).where(Participant.meeting_id == meeting.id, Participant.user_id == user.id))
    if person is None:
        person = Participant(meeting_id=meeting.id, user_id=user.id, name=user.name,
                             mode=MODE_FOR_ROLE.get(user.role, "listening"))
        db.add(person)
    person.role = n.role if person.role != "host" else "host"
    person.status = "admitted"
    person.detail = "invited"
    person.join_key = None
    n.status = "accepted"
    db.commit()
    db.refresh(person)
    await manager.broadcast(meeting.id, {"type": "participant_added", "id": person.id, "name": person.name})
    return out(n, meeting)


@router.post("/{notification_id}/restore", response_model=NotificationOut)
def restore(notification_id: int, user: User = Depends(require_user), db: Session = Depends(get_db)):
    """Undo a decline."""
    n = get_mine_or_404(db, user, notification_id)
    if n.kind != "invite" or n.status != "declined":
        raise HTTPException(409, "Only a declined invitation can be restored.")
    n.status = "pending"
    db.commit()
    return out(n, db.get(Meeting, n.meeting_id))
