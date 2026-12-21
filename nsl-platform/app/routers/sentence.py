"""Build a Nepali sentence from recognised signs and fingerspelled letters.

Stateless: nothing is stored and no meeting data is read, so the call needs no login.
The live room calls it when a sentence ends, and again when the signer changes an option
(subject, tense, sentence type, mode) or picks another word for an uncertain sign.
"""

from fastapi import APIRouter
from fastapi.concurrency import run_in_threadpool

from app.sentence.api_models import SentenceBuildOut, SentenceBuildRequest
from app.sentence import build

router = APIRouter(prefix="/sentence", tags=["sentence"])


@router.post("/build", response_model=SentenceBuildOut)
async def build_sentence(data: SentenceBuildRequest):
    units = [u.model_dump(exclude_none=True) for u in data.units]
    return await run_in_threadpool(build, units, data.options.model_dump())
