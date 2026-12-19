import json
import secrets
from dataclasses import dataclass

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app import notify, rag
from app.accounts import current_user
from app.database import get_db
from app.models import Meeting, Message, Notification, Participant, User, utcnow
from app.schemas import (
    InviteCreate,
    InviteOut,
    MeetingCreate,
    MeetingOut,
    MeetingUpdate,
    ParticipantCreate,
    ParticipantOut,
    ParticipantRename,
    SpeakerSet,
)
from app.security import check_pin, hash_pin
from app.websocket import manager

router = APIRouter(prefix="/meetings", tags=["meetings"])


# ---------- helpers shared with the other routers ----------

def get_meeting_or_404(db: Session, meeting_id: int) -> Meeting:
    meeting = db.get(Meeting, meeting_id)
    if meeting is None:
        raise HTTPException(404, "Meeting not found")
    return meeting


def has_pin(meeting: Meeting, pin: str | None) -> bool:
    return bool(pin) and check_pin(pin, meeting.pin_hash)


@dataclass
class Caller:
    """Who is calling, for one meeting. Each route decides which meeting states it allows."""
    meeting: Meeting
    user: User | None
    me: Participant | None     # the signed-in user's admitted participant row in this meeting
    moderator: bool            # PIN, owner, or signed-in host/moderator

    @property
    def role(self) -> str | None:
        if self.me is not None and (self.me.role != "participant" or not self.moderator):
            return self.me.role
        return "host" if self.moderator else ("participant" if self.me is not None else None)


def caller_for(db: Session, meeting: Meeting, pin: str | None, user: User | None) -> Caller:
    me = None
    if user is not None:
        me = db.scalar(select(Participant).where(
            Participant.meeting_id == meeting.id, Participant.user_id == user.id, Participant.status == "admitted",
        ))
    moderator = (
        has_pin(meeting, pin)
        or (user is not None and meeting.owner_id == user.id)
        or (me is not None and me.role in ("host", "moderator"))
    )
    return Caller(meeting, user, me, moderator)


def get_caller(
    meeting_id: int,
    x_moderator_pin: str | None = Header(default=None),
    user: User | None = Depends(current_user),
    db: Session = Depends(get_db),
) -> Caller:
    return caller_for(db, get_meeting_or_404(db, meeting_id), x_moderator_pin, user)


def require_moderator(caller: Caller = Depends(get_caller)) -> Meeting:
    if not caller.moderator:
        if caller.user is None:
            raise HTTPException(401, "Sign in as the host or a moderator to do this.")
        raise HTTPException(403, "Only the host or a moderator can do this.")
    return caller.meeting


def require_member(caller: Caller = Depends(get_caller)) -> Caller:
    """Moderators, and signed-in people who were admitted to the meeting."""
    if not caller.moderator and caller.me is None:
        if caller.user is None:
            raise HTTPException(401, "Sign in to take part in this meeting.")
        raise HTTPException(403, "You are not a participant of this meeting.")
    return caller


def ensure_live(meeting: Meeting):
    if meeting.status != "live":
        raise HTTPException(409, "This meeting has ended.")


def ensure_not_published(meeting: Meeting):
    if meeting.published:
        raise HTTPException(409, "This meeting is published. Unpublish it before changing it.")


def message_count(db: Session, meeting_id: int) -> int:
    return db.scalar(
        select(func.count()).select_from(Message)
        .where(Message.meeting_id == meeting_id, Message.removed.is_(False))
    ) or 0


def meeting_out(db: Session, meeting: Meeting, moderator: bool = False, caller: Caller | None = None) -> MeetingOut:
    if caller is not None:
        moderator = caller.moderator
    people = db.scalars(
        select(Participant).where(Participant.meeting_id == meeting.id).order_by(Participant.id)
    ).all()
    return MeetingOut(
        id=meeting.id,
        code=meeting.code,
        title=meeting.title,
        description=meeting.description,
        host_name=meeting.host_name,
        topic=meeting.topic,
        visibility=meeting.visibility,
        status=meeting.status,
        published=meeting.published,
        recording=meeting.recording,
        tts=meeting.tts,
        countdown=meeting.countdown,
        waiting_room=meeting.waiting_room,
        current_speaker_id=meeting.current_speaker_id,
        transcript_version=meeting.transcript_version,
        message_count=message_count(db, meeting.id),
        summaries=json.loads(meeting.summaries or "{}"),
        is_moderator=moderator,
        my_role=caller.role if caller is not None else ("host" if moderator else None),
        my_participant_id=caller.me.id if caller is not None and caller.me is not None else None,
        created_at=meeting.created_at,
        ended_at=meeting.ended_at,
        published_at=meeting.published_at,
        participants=[ParticipantOut.model_validate(p) for p in people if p.status == "admitted"],
        waiting=[ParticipantOut.model_validate(p) for p in people if p.status == "waiting"] if moderator else [],
    )


def get_participant_or_404(db: Session, meeting: Meeting, participant_id: int) -> Participant:
    person = db.get(Participant, participant_id)
    if person is None or person.meeting_id != meeting.id:
        raise HTTPException(404, "Participant not found")
    return person


def new_code(db: Session) -> str:
    while True:
        code = f"SKT-{secrets.randbelow(9000) + 1000}"
        if db.scalar(select(Meeting.id).where(Meeting.code == code)) is None:
            return code


# ---------- meetings ----------

@router.post("", response_model=MeetingOut, status_code=201)
def create_meeting(data: MeetingCreate, user: User | None = Depends(current_user), db: Session = Depends(get_db)):
    meeting = Meeting(
        owner_id=user.id if user else None,
        code=new_code(db),
        title=data.title,
        description=data.description,
        host_name=data.host_name,
        visibility=data.visibility,
        recording=data.recording,
        tts=data.tts,
        countdown=data.countdown,
        waiting_room=data.waiting_room,
        pin_hash=hash_pin(data.pin),
    )
    db.add(meeting)
    db.flush()

    # The host is a participant too, and the default speaker, so the host's messages are attributed to them
    host = Participant(meeting_id=meeting.id, user_id=user.id if user else None, name=data.host_name, role="host", mode="sign")
    db.add(host)
    db.flush()
    meeting.current_speaker_id = host.id

    for email in {e.strip().lower() for e in data.invites if notify.EMAIL.match(e.strip())}:
        notify.invite(db, meeting, email, "participant", data.host_name)

    db.commit()
    db.refresh(meeting)
    return meeting_out(db, meeting, caller=caller_for(db, meeting, data.pin, user))


@router.get("", response_model=list[MeetingOut])
def list_meetings(
    ids: str = Query("", description="Comma-separated meeting ids, e.g. 1,4,7"),
    user: User | None = Depends(current_user),
    db: Session = Depends(get_db),
):
    """My meetings: those the signed-in user owns or was admitted to, plus the ids this browser sends
    (meetings it created or joined as a guest)."""
    wanted = [int(x) for x in ids.split(",") if x.strip().isdigit()][:100]
    conditions = [Meeting.id.in_(wanted)] if wanted else []
    if user is not None:
        joined = select(Participant.meeting_id).where(Participant.user_id == user.id, Participant.status == "admitted")
        conditions += [Meeting.owner_id == user.id, Meeting.id.in_(joined)]
    if not conditions:
        return []
    rows = db.scalars(select(Meeting).where(or_(*conditions)).order_by(Meeting.created_at.desc())).all()
    return [meeting_out(db, m, caller=caller_for(db, m, None, user)) for m in rows]


@router.get("/{meeting_id}", response_model=MeetingOut)
def get_meeting(caller: Caller = Depends(get_caller), db: Session = Depends(get_db)):
    return meeting_out(db, caller.meeting, caller=caller)


@router.patch("/{meeting_id}", response_model=MeetingOut)
async def update_meeting(
    data: MeetingUpdate,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    changes = data.model_dump(exclude_unset=True, exclude_none=True)
    if changes.get("visibility") == "private" and meeting.published:
        raise HTTPException(409, "This meeting is published. Unpublish it before making it private.")
    for key, value in changes.items():
        setattr(meeting, key, value)
    db.commit()
    await manager.broadcast(meeting.id, {"type": "meeting_updated"})
    return meeting_out(db, meeting, moderator=True)


@router.delete("/{meeting_id}", status_code=204)
async def delete_meeting(
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    meeting_id = meeting.id
    db.execute(delete(Message).where(Message.meeting_id == meeting_id))
    db.execute(delete(Notification).where(Notification.meeting_id == meeting_id))
    db.execute(delete(Participant).where(Participant.meeting_id == meeting_id))
    db.delete(meeting)
    db.commit()
    rag.remove_meeting(meeting_id)
    await manager.broadcast(meeting_id, {"type": "meeting_deleted"})


@router.post("/{meeting_id}/end", response_model=MeetingOut)
async def end_meeting(
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    ensure_live(meeting)
    meeting.status = "ended"
    meeting.ended_at = utcnow()
    # Anyone still waiting to get in will never be admitted now
    for person in db.scalars(
        select(Participant).where(Participant.meeting_id == meeting.id, Participant.status == "waiting")
    ):
        person.status = "denied"
    db.commit()
    await manager.broadcast(meeting.id, {"type": "meeting_ended"})
    return meeting_out(db, meeting, moderator=True)


@router.post("/{meeting_id}/publish", response_model=MeetingOut)
async def publish_meeting(
    meeting: Meeting = Depends(require_moderator),
    user: User | None = Depends(current_user),
    db: Session = Depends(get_db),
):
    if meeting.published:
        raise HTTPException(409, "This meeting is already published.")
    if meeting.visibility != "public":
        raise HTTPException(400, "Only public meetings can be published.")
    if meeting.status == "live":
        raise HTTPException(400, "End the meeting before publishing it.")
    if not meeting.recording or not message_count(db, meeting.id):
        raise HTTPException(400, "There is no transcript to publish.")

    meeting.published = True
    meeting.published_at = utcnow()
    notify.to_users(db, notify.members(db, meeting), meeting, "published", user.name if user else meeting.host_name,
                    exclude=user.id if user else None)
    db.commit()
    await manager.broadcast(meeting.id, {"type": "meeting_published"})
    return meeting_out(db, meeting, moderator=True)


@router.post("/{meeting_id}/unpublish", response_model=MeetingOut)
async def unpublish_meeting(
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    meeting.published = False
    meeting.published_at = None
    db.commit()
    await manager.broadcast(meeting.id, {"type": "meeting_unpublished"})
    return meeting_out(db, meeting, moderator=True)


@router.put("/{meeting_id}/speaker", response_model=MeetingOut)
async def set_speaker(
    data: SpeakerSet,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    ensure_live(meeting)
    name = "Unknown speaker"
    if data.participant_id is not None:
        person = db.get(Participant, data.participant_id)
        if person is None or person.meeting_id != meeting.id or person.status != "admitted":
            raise HTTPException(400, "That participant is not in this meeting")
        name = person.name

    meeting.current_speaker_id = data.participant_id
    db.commit()
    await manager.broadcast(
        meeting.id,
        {"type": "speaker_changed", "speaker_id": data.participant_id, "speaker_name": name},
    )
    return meeting_out(db, meeting, moderator=True)


# ---------- participants ----------

@router.post("/{meeting_id}/participants", response_model=ParticipantOut, status_code=201)
async def add_participant(
    data: ParticipantCreate,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    ensure_not_published(meeting)
    taken = db.scalar(
        select(Participant.id).where(
            Participant.meeting_id == meeting.id,
            Participant.status == "admitted",
            func.lower(Participant.name) == data.name.lower(),
        )
    )
    if taken is not None:
        raise HTTPException(409, "That person is already in this meeting.")

    person = Participant(meeting_id=meeting.id, name=data.name, role=data.role, mode=data.mode)
    db.add(person)
    db.commit()
    db.refresh(person)
    await manager.broadcast(
        meeting.id, {"type": "participant_added", "id": person.id, "name": person.name}
    )
    return person


@router.post("/{meeting_id}/invites", response_model=InviteOut, status_code=201)
def invite_by_email(
    data: InviteCreate,
    meeting: Meeting = Depends(require_moderator),
    user: User | None = Depends(current_user),
    db: Session = Depends(get_db),
):
    """An in-app invitation (no email is sent). The person joins the participant list when they accept."""
    ensure_not_published(meeting)
    if not notify.EMAIL.match(data.email):
        raise HTTPException(400, "Enter a valid email address.")
    sent = notify.invite(db, meeting, data.email, data.role, user.name if user else meeting.host_name)
    db.commit()
    return InviteOut(email=data.email.lower(), sent=sent)


@router.put("/{meeting_id}/participants/{participant_id}", response_model=ParticipantOut)
async def rename_participant(
    participant_id: int,
    data: ParticipantRename,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    person = get_participant_or_404(db, meeting, participant_id)
    person.name = data.name
    db.commit()
    await manager.broadcast(
        meeting.id, {"type": "participant_renamed", "id": person.id, "name": person.name}
    )
    return person


@router.delete("/{meeting_id}/participants/{participant_id}", response_model=ParticipantOut)
async def remove_participant(
    participant_id: int,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    """Removing someone never deletes or re-attributes their earlier messages, so the row stays."""
    person = get_participant_or_404(db, meeting, participant_id)
    if person.role == "host":
        raise HTTPException(409, "You can't remove the host.")
    person.status = "removed"
    if meeting.current_speaker_id == person.id:
        meeting.current_speaker_id = None
    db.commit()
    await manager.broadcast(meeting.id, {"type": "participant_removed", "id": person.id})
    return person


@router.post("/{meeting_id}/participants/{participant_id}/admit", response_model=ParticipantOut)
async def admit_participant(
    participant_id: int,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    person = get_participant_or_404(db, meeting, participant_id)
    if person.status != "waiting":
        raise HTTPException(404, "That request is no longer waiting.")
    person.status = "admitted"
    db.commit()
    await manager.broadcast(
        meeting.id, {"type": "participant_added", "id": person.id, "name": person.name}
    )
    return person


@router.post("/{meeting_id}/participants/{participant_id}/deny", response_model=ParticipantOut)
async def deny_participant(
    participant_id: int,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    person = get_participant_or_404(db, meeting, participant_id)
    if person.status != "waiting":
        raise HTTPException(404, "That request is no longer waiting.")
    person.status = "denied"
    db.commit()
    await manager.broadcast(meeting.id, {"type": "join_denied", "id": person.id})
    return person
