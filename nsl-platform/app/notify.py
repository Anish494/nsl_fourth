"""Creating notifications. The routers call these right before they commit.

Who gets what:
- invite:    the invited email address (works before that person has an account)
- join:      the host and moderators, when someone joins or asks to join by room code
- published: everyone in the meeting with an account, when its transcript is published
- summary:   everyone in the meeting with an account, when a summary is generated
The person who caused the event never gets a notification about it.
"""
import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Meeting, Notification, Participant, User

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def members(db: Session, meeting: Meeting, moderators_only: bool = False) -> set[int]:
    """User ids of the owner and the admitted participants who have accounts."""
    q = select(Participant.user_id).where(
        Participant.meeting_id == meeting.id, Participant.status == "admitted", Participant.user_id.is_not(None),
    )
    if moderators_only:
        q = q.where(Participant.role.in_(("host", "moderator")))
    ids = set(db.scalars(q))
    if meeting.owner_id is not None:
        ids.add(meeting.owner_id)
    return ids


def to_users(db: Session, user_ids: set[int], meeting: Meeting, kind: str, actor: str,
             status: str = "", exclude: int | None = None):
    for uid in user_ids - {exclude}:
        db.add(Notification(user_id=uid, meeting_id=meeting.id, kind=kind, actor=actor, status=status))


def invite(db: Session, meeting: Meeting, email: str, role: str, actor: str) -> bool:
    """Adds an invitation for one email. Returns False when it was skipped: the address is the host's,
    already has a pending or accepted invitation, or belongs to someone already in the meeting."""
    email = email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is not None:
        if user.id == meeting.owner_id:
            return False
        inside = db.scalar(select(Participant.id).where(
            Participant.meeting_id == meeting.id, Participant.user_id == user.id, Participant.status == "admitted",
        ))
        if inside is not None:
            return False
    already = db.scalar(select(Notification.id).where(
        Notification.meeting_id == meeting.id, Notification.kind == "invite",
        Notification.email == email, Notification.status.in_(("pending", "accepted")),
    ))
    if already is not None:
        return False
    db.add(Notification(email=email, meeting_id=meeting.id, kind="invite", actor=actor, status="pending", role=role))
    return True
