"""Request and response models for POST /sentence/build (kept here so the sentence package stands alone)."""

from typing import Literal

from pydantic import BaseModel, Field


class SentenceTop(BaseModel):
    label: str = Field(max_length=40)
    conf: float = Field(ge=0, le=1)


class SentenceUnit(BaseModel):
    # A recognised clip (label, conf, top3, accepted, t0, t1), a marker (kind "join" / "space"),
    # or a fingerspelled word fixed by the signer (kind "spelled", text)
    id: str | None = Field(default=None, max_length=64)
    kind: Literal["word", "letter", "join", "space", "spelled"] | None = None
    label: str | None = Field(default=None, max_length=40)
    text: str | None = Field(default=None, max_length=60)   # kind "spelled": a spelling picked in the review
    conf: float | None = Field(default=None, ge=0, le=1)
    top3: list[SentenceTop] | None = Field(default=None, max_length=5)
    accepted: bool | None = None
    t0: float | None = None
    t1: float | None = None


class SentenceOptions(BaseModel):
    mode: Literal["rule", "direct"] = "rule"
    subject: Literal["auto", "1sg", "1pl", "2", "hon", "3sg", "3f", "3m"] = "auto"
    tense: Literal["auto", "present", "past", "future"] = "auto"
    mood: Literal["auto", "statement", "question", "request"] = "auto"


class SentenceBuildRequest(BaseModel):
    units: list[SentenceUnit] = Field(min_length=1, max_length=80)
    options: SentenceOptions = SentenceOptions()


class SentenceAlternative(BaseModel):
    label: str | None = None
    text: str
    conf: float | None = None


class SentenceToken(BaseModel):
    id: str
    kind: Literal["word", "spelled"]
    label: str | None = None
    text: str
    conf: float
    uncertain: bool
    verified: bool | None = None
    letters: list[str] | None = None
    alternatives: list[SentenceAlternative] = []
    unit_ids: list[str] = []


class SentenceBuildOut(BaseModel):
    text: str
    literal: str
    mode: Literal["rule", "direct"]
    fallback: bool
    tense: str | None = None
    mood: str | None = None
    subject: str | None = None
    tokens: list[SentenceToken]
    dropped: int
    notes: list[str]
    confidence: float
