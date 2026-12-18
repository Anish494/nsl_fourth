from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


UTCDatetime = Annotated[datetime, AfterValidator(_as_utc)]

class MeetingCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    pin: str = Field(min_length=4, max_length=32)


class ParticipantCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class ParticipantOut(BaseModel):
    id: int
    name: str

    model_config = {"from_attributes": True}


class SpeakerSet(BaseModel):
    participant_id: int | None = None     # None = "unknown speaker"


class MeetingOut(BaseModel):
    id: int
    title: str
    status: str
    current_speaker_id: int | None
    created_at: UTCDatetime
    participants: list[ParticipantOut]


class MessageCreate(BaseModel):
    model_config = {"str_strip_whitespace": True}

    text: str = Field(min_length=1, max_length=2000)
    source: Literal["typed", "speech", "sign"]
    raw_words: list[str] | None = Field(default=None, max_length=20)


class MessageOut(BaseModel):
    id: int
    meeting_id: int
    speaker_id: int | None
    speaker_name: str
    text: str
    source: str
    assigned_by: str
    raw_words: list[str] | None = None
    created_at: UTCDatetime


class PublicMeetingOut(BaseModel):
    id: int
    title: str
    published_at: UTCDatetime | None


class PublicMeetingDetail(PublicMeetingOut):
    summary: str | None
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