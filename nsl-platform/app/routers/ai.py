"""AI summaries and the transcript assistant (RAG over ChromaDB)."""
import json
import logging

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import assistant, rag
from app.database import get_db
from app.models import Meeting, Message, utcnow
from app.routers.meetings import get_meeting_or_404, has_pin, require_moderator
from app.routers.messages import speaker_name
from app.schemas import AskOut, AskRelated, AskRequest, AskSource, SummaryRequest, _as_utc

router = APIRouter(prefix="/meetings/{meeting_id}", tags=["ai"])
log = logging.getLogger("uvicorn.error")

UNAVAILABLE = "The AI service is unavailable right now. Your transcript is safe; try again in a moment."


@router.post("/summaries")
def generate_summary(
    data: SummaryRequest,
    meeting: Meeting = Depends(require_moderator),
    db: Session = Depends(get_db),
):
    """Summaries are only made on request. Removed messages are left out. The result is stored on the meeting."""
    if not meeting.recording:
        raise HTTPException(400, "Transcript recording was off, so there is nothing to summarise.")
    rows = db.scalars(
        select(Message)
        .where(Message.meeting_id == meeting.id, Message.removed.is_(False))
        .order_by(Message.id)
    ).all()
    if not rows:
        raise HTTPException(400, "This meeting has no accepted sentences.")

    names = [speaker_name(db, m.speaker_id) for m in rows]
    lines = [(n, m.source, m.text) for n, m in zip(names, rows)]
    try:
        result = assistant.summarize(data.type, lines)
    except Exception as e:
        log.warning("summary failed: %s", e)
        raise HTTPException(503, UNAVAILABLE)

    if "items" in result:   # point each action item back at its transcript message
        result["items"] = [
            {
                "id": f"{rows[i['line'] - 1].id}-{n}",
                "task": i["task"],
                "person": i["person"],
                "due": i["due"],
                "source_id": rows[i["line"] - 1].id,
                "source_created_at": _as_utc(rows[i["line"] - 1].created_at).isoformat(),
            }
            for n, i in enumerate(result["items"])
        ]

    summary = {
        "type": data.type,
        **result,
        "generated_at": utcnow().isoformat(),
        "by": data.by or "Host",
        "version": meeting.transcript_version,
        "sentences": len(rows),
        "speakers": len(set(names)),
        "ai_generated": True,
    }
    stored = json.loads(meeting.summaries or "{}")
    stored[data.type] = summary
    meeting.summaries = json.dumps(stored, ensure_ascii=False)
    db.commit()
    return summary


@router.post("/ask", response_model=AskOut)
def ask(
    meeting_id: int,
    data: AskRequest,
    x_moderator_pin: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    """Published meetings: anyone may ask. Otherwise only PIN holders (until accounts exist)."""
    meeting = get_meeting_or_404(db, meeting_id)
    if not meeting.published:
        if not x_moderator_pin:
            raise HTTPException(401, "Only the host can ask about a meeting that is not published.")
        if not has_pin(meeting, x_moderator_pin):
            raise HTTPException(403, "You don't have access to this meeting's assistant.")
    if not meeting.recording:
        raise HTTPException(400, "Transcript recording was off, so there is nothing to ask about.")

    try:
        hits = rag.search(db, meeting.id, data.question)
    except Exception as e:
        log.warning("rag search failed: %s", e)
        raise HTTPException(503, UNAVAILABLE)
    if not hits:
        return AskOut(kind="insufficient", answer="The transcript doesn't say.", sources=[], related=[])

    # Give the model the closest lines in the order they were said
    chosen = sorted((m for m, _ in hits), key=lambda m: m.id)
    names = {m.id: speaker_name(db, m.speaker_id) for m in chosen}
    lines = [(names[m.id], m.source, m.text) for m in chosen]
    try:
        insufficient, text, order = assistant.answer(data.question, lines)
    except Exception as e:
        log.warning("ask failed: %s", e)
        raise HTTPException(503, UNAVAILABLE)

    if insufficient:
        related = [
            AskRelated(id=m.id, label=" ".join(m.text.split()[:4]), created_at=m.created_at)
            for m, _ in hits[:2]
        ]
        return AskOut(kind="insufficient", answer="The transcript doesn't say.", sources=[], related=related)

    sources = [
        AskSource(id=chosen[i].id, speaker=names[chosen[i].id], source=chosen[i].source,
                  text=chosen[i].text, created_at=chosen[i].created_at)
        for i in order
    ]
    return AskOut(kind="answer", answer=text, sources=sources, related=[])
