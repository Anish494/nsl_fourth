from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class Meeting(Base):
    __tablename__ = "meetings"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(12), unique=True, index=True)   # SKT-1234
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text, default="")
    host_name: Mapped[str] = mapped_column(String(100), default="Host")
    topic: Mapped[str] = mapped_column(String(50), default="Community")
    visibility: Mapped[str] = mapped_column(String(10), default="private")   # private | public
    pin_hash: Mapped[str] = mapped_column(String(64))

    status: Mapped[str] = mapped_column(String(20), default="live")          # live | ended
    published: Mapped[bool] = mapped_column(Boolean, default=False)          # only an ended public meeting

    # Settings chosen when the meeting is created
    recording: Mapped[bool] = mapped_column(Boolean, default=True)
    tts: Mapped[bool] = mapped_column(Boolean, default=True)
    countdown: Mapped[int] = mapped_column(Integer, default=5)
    waiting_room: Mapped[bool] = mapped_column(Boolean, default=False)

    current_speaker_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    summaries: Mapped[str] = mapped_column(Text, default="{}")               # JSON: {type: summary}
    transcript_version: Mapped[int] = mapped_column(Integer, default=0)      # bumped on every transcript change

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Participant(Base):
    __tablename__ = "participants"

    id: Mapped[int] = mapped_column(primary_key=True)
    meeting_id: Mapped[int] = mapped_column(ForeignKey("meetings.id"))
    name: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(20), default="participant")    # host | moderator | participant
    mode: Mapped[str] = mapped_column(String(20), default="listening")      # sign | speech | typed | listening
    # waiting | admitted | denied | removed. Removed people stay as rows so their messages keep their name.
    status: Mapped[str] = mapped_column(String(20), default="admitted")
    detail: Mapped[str] = mapped_column(String(200), default="")             # e.g. "via room code"
    join_key: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)  # secret for polling a join request
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (UniqueConstraint("meeting_id", "client_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    meeting_id: Mapped[int] = mapped_column(ForeignKey("meetings.id"))
    speaker_id: Mapped[int | None] = mapped_column(ForeignKey("participants.id"), nullable=True)
    text: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(10))                    # typed | speech | sign
    assigned_by: Mapped[str] = mapped_column(String(20), default="moderator")
    confirmed: Mapped[bool] = mapped_column(Boolean, default=True)
    raw_words: Mapped[str | None] = mapped_column(Text, nullable=True)  # JSON list of the signed words, when a sentence was built from them
    client_id: Mapped[str | None] = mapped_column(String(64), nullable=True)  # makes a retried post idempotent
    edited: Mapped[bool] = mapped_column(Boolean, default=False)
    removed: Mapped[bool] = mapped_column(Boolean, default=False)      # soft delete: kept as a "message removed" placeholder
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
