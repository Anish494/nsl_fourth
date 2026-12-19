from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


UTCDatetime = Annotated[datetime, AfterValidator(_as_utc)]

Visibility = Literal["private", "public"]
Mode = Literal["sign", "speech", "typed", "listening"]
SummaryType = Literal["short", "detailed", "keypoints", "decisions", "actions"]


class MeetingCreate(BaseModel):
    model_config = {"str_strip_whitespace": True}

    title: str = Field(min_length=1, max_length=200)
    pin: str = Field(min_length=4, max_length=32)
    description: str = Field(default="", max_length=2000)
    host_name: str = Field(default="Host", min_length=1, max_length=100)
    visibility: Visibility = "private"
    recording: bool = True
    tts: bool = True
    countdown: int = Field(default=5, ge=0, le=60)
    waiting_room: bool = False


class MeetingUpdate(BaseModel):
    model_config = {"str_strip_whitespace": True}

    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    visibility: Visibility | None = None
    recording: bool | None = None
    tts: bool | None = None
    countdown: int | None = Field(default=None, ge=0, le=60)
    waiting_room: bool | None = None


class ParticipantCreate(BaseModel):
    model_config = {"str_strip_whitespace": True}

    name: str = Field(min_length=1, max_length=100)
    role: Literal["participant", "moderator"] = "participant"
    mode: Mode = "listening"


class ParticipantRename(BaseModel):
    model_config = {"str_strip_whitespace": True}

    name: str = Field(min_length=1, max_length=100)


class ParticipantOut(BaseModel):
    id: int
    name: str
    role: str
    mode: str
    status: str
    detail: str

    model_config = {"from_attributes": True}


class SpeakerSet(BaseModel):
    participant_id: int | None = None     # None = "unknown speaker"


class MeetingOut(BaseModel):
    id: int
    code: str
    title: str
    description: str
    host_name: str
    topic: str
    visibility: str
    status: str                           # live | ended
    published: bool
    recording: bool
    tts: bool
    countdown: int
    waiting_room: bool
    current_speaker_id: int | None
    transcript_version: int
    message_count: int                    # messages that are not removed
    summaries: dict
    is_moderator: bool                    # the request carried this meeting's moderator PIN
    created_at: UTCDatetime
    ended_at: UTCDatetime | None
    published_at: UTCDatetime | None
    participants: list[ParticipantOut]    # admitted people only
    waiting: list[ParticipantOut]         # join requests; only filled for moderators


class MessageCreate(BaseModel):
    model_config = {"str_strip_whitespace": True}

    text: str = Field(min_length=1, max_length=2000)
    source: Literal["typed", "speech", "sign"]
    raw_words: list[str] | None = Field(default=None, max_length=20)
    client_id: str | None = Field(default=None, max_length=64)


class MessageOut(BaseModel):
    id: int
    meeting_id: int
    speaker_id: int | None
    speaker_name: str
    text: str
    source: str
    assigned_by: str
    raw_words: list[str] | None = None
    client_id: str | None = None
    edited: bool = False
    removed: bool = False
    created_at: UTCDatetime


class PublicMeetingOut(BaseModel):
    id: int
    code: str
    title: str
    description: str
    topic: str
    host_name: str
    created_at: UTCDatetime
    ended_at: UTCDatetime | None
    published_at: UTCDatetime | None
    message_count: int
    participant_count: int
    has_summary: bool


class PublicMeetingDetail(PublicMeetingOut):
    summaries: dict
    messages: list[MessageOut]


class MessageUpdate(BaseModel):
    model_config = {"str_strip_whitespace": True}

    text: str | None = Field(default=None, min_length=1, max_length=2000)
    speaker_id: int | None = None


class ComposeRequest(BaseModel):
    words: list[str] = Field(min_length=1, max_length=20)


class ComposeOut(BaseModel):
    candidates: list[str]
    unclear: bool
    fallback: bool


class JoinRequest(BaseModel):
    model_config = {"str_strip_whitespace": True}

    name: str = Field(min_length=1, max_length=100)
    mode: Mode = "listening"


class JoinOut(BaseModel):
    status: Literal["admitted", "waiting"]
    meeting_id: int
    code: str
    title: str
    host_name: str
    participant_id: int
    request_id: str | None = None         # only while waiting: poll and cancel with it


class JoinStatus(BaseModel):
    status: Literal["waiting", "admitted", "denied", "cancelled"]
    code: str | None = None


class SummaryRequest(BaseModel):
    type: SummaryType
    by: str = Field(default="Host", max_length=100)


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=500)


class AskSource(BaseModel):
    id: int
    speaker: str
    source: str
    text: str
    created_at: UTCDatetime


class AskRelated(BaseModel):
    id: int
    label: str
    created_at: UTCDatetime


class AskOut(BaseModel):
    kind: Literal["answer", "insufficient"]
    answer: str
    sources: list[AskSource]
    related: list[AskRelated]
