"""Retrieval for the AI assistant.

Every stored, non-removed transcript message (typed, spoken, or composed from signed words) is embedded with
Gemini and kept in a persistent ChromaDB collection, tagged with its meeting id. Only the text is embedded;
speaker names are read from the database at answer time, so renaming someone needs no re-indexing.

Indexing runs after the response is sent and never breaks a live meeting: failures are logged, and
ensure_indexed() repairs the index from the database before every search.
"""
import logging
import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.llm import LLMError
from app.models import Message

load_dotenv()
log = logging.getLogger("uvicorn.error")

CHROMA_DIR = Path(os.getenv("NSL_CHROMA_DIR") or Path(__file__).resolve().parent.parent / "data" / "chroma")
COLLECTION = "meeting_messages"


@lru_cache(maxsize=1)
def _collection():
    import chromadb

    client = chromadb.PersistentClient(
        path=str(CHROMA_DIR), settings=chromadb.Settings(anonymized_telemetry=False)
    )
    return client.get_or_create_collection(
        COLLECTION, embedding_function=None, metadata={"hnsw:space": "cosine"}
    )


@lru_cache(maxsize=1)
def _embedder():
    from langchain_google_genai import GoogleGenerativeAIEmbeddings

    key = os.getenv("GEMINI_API_KEY")
    if not key:
        raise LLMError("GEMINI_API_KEY is not set")
    model = os.getenv("GEMINI_EMBED_MODEL", "gemini-embedding-001")
    return GoogleGenerativeAIEmbeddings(model=model, google_api_key=key)


def _upsert(meeting_id: int, items: list[tuple[int, str]]):
    """items: (message id, text). Raises on embedding failure."""
    if not items:
        return
    vectors = _embedder().embed_documents([text for _, text in items])
    _collection().upsert(
        ids=[str(mid) for mid, _ in items],
        embeddings=vectors,
        documents=[text for _, text in items],
        metadatas=[{"meeting_id": meeting_id} for _ in items],
    )


def index_message(message):
    """Background task after a message is posted or edited. message is a MessageOut."""
    if message.id <= 0:            # transient (recording off): never stored
        return
    if message.removed:
        remove_message(message.id)
        return
    try:
        _upsert(message.meeting_id, [(message.id, message.text)])
    except Exception as e:  # network, rate limit, missing key: ensure_indexed() catches up later
        log.warning("rag: indexing message %s failed: %s", message.id, e)


def remove_message(message_id: int):
    try:
        _collection().delete(ids=[str(message_id)])
    except Exception as e:
        log.warning("rag: removing message %s failed: %s", message_id, e)


def remove_meeting(meeting_id: int):
    try:
        _collection().delete(where={"meeting_id": meeting_id})
    except Exception as e:
        log.warning("rag: removing meeting %s failed: %s", meeting_id, e)


def ensure_indexed(db: Session, meeting_id: int) -> list[Message]:
    """Make the index match the database for one meeting. Returns the meeting's live (non-removed) messages."""
    rows = db.scalars(
        select(Message)
        .where(Message.meeting_id == meeting_id, Message.removed.is_(False))
        .order_by(Message.id)
    ).all()
    stored = _collection().get(where={"meeting_id": meeting_id}, include=["documents"])
    have = dict(zip(stored["ids"], stored["documents"]))

    wanted = {str(m.id) for m in rows}
    stale = [i for i in have if i not in wanted]
    if stale:
        _collection().delete(ids=stale)

    missing = [(m.id, m.text) for m in rows if have.get(str(m.id)) != m.text]
    for start in range(0, len(missing), 100):           # batch the embedding calls
        _upsert(meeting_id, missing[start:start + 100])
    return rows


def search(db: Session, meeting_id: int, question: str, k: int = 6) -> list[tuple[Message, float]]:
    """The k transcript messages closest to the question, best first, with cosine distance (0 = identical)."""
    rows = ensure_indexed(db, meeting_id)
    if not rows:
        return []
    by_id = {str(m.id): m for m in rows}
    query = _embedder().embed_query(question)
    found = _collection().query(
        query_embeddings=[query], n_results=min(k, len(rows)), where={"meeting_id": meeting_id}
    )
    return [
        (by_id[i], d)
        for i, d in zip(found["ids"][0], found["distances"][0])
        if i in by_id
    ]
