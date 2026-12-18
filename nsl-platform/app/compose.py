from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel, Field
import time
from .llm import get_llm

DEFAULT_LANGUAGE = "the same language as the recent conversation (English if there is none)"

SYSTEM = """You turn signed words into natural sentences for a live meeting transcript.

The words were recognised from Nepali Sign Language, in the order they were signed by ONE person.

Rules:
- Use only the given words as content. You may add small grammar words (pronouns, "is/are/am", tense, "the", "to") and reorder the words, because sign language grammar differs from spoken grammar.
- Never add new facts, names, places or numbers that are not in the words or clearly stated in the recent conversation.
- Do not add action verbs that were not signed (for example "take", "want", "need", "go"). Only linking or helper words are allowed: is, am, are, do, does, will, have.
- When the recent conversation does not support a more specific reading, put the most literal candidate first.
- The signer is {speaker}. "I" and "me" mean {speaker}.
- Facial expression is not captured, so a statement and a question can look identical. If the words could be either, give both versions as separate candidates.
- Give 1 to 3 candidates, most likely first. If the words do not form a clear thought, give just the words joined, and set unclear to true.
- Write in {language}."""

prompt = ChatPromptTemplate.from_messages(
    [
        ("system", SYSTEM),
        ("human", "Recent conversation (oldest first):\n{context}\n\nSigned words: {words}"),
    ]
)


class Composed(BaseModel):
    candidates: list[str] = Field(description="1 to 3 sentences, most likely first")
    unclear: bool = Field(description="True if the words do not form a clear thought")


def compose(words, speaker, recent_lines, language=DEFAULT_LANGUAGE):
    words = [w.strip() for w in words if w and w.strip()]
    if not words:
        return {"candidates": [], "unclear": True, "fallback": False}

    try:
        chain = prompt | get_llm().with_structured_output(Composed, method="json_schema")
        t0 = time.perf_counter()

        result = chain.invoke(
            {
                "speaker": speaker or "an unknown speaker",
                "language": language,
                "context": "\n".join(recent_lines[-6:]) or "(no earlier lines)",
                "words": ", ".join(words),
            }
        )
        print(f"compose: Gemini took {time.perf_counter() - t0:.2f}s")
        candidates = [c.strip() for c in result.candidates if c.strip()]
        if candidates:
            return {"candidates": candidates[:3], "unclear": result.unclear, "fallback": False}
    except Exception as e:  # rate limit, network, bad key, bad output...
        print(f"compose: Gemini failed: {e}")

    # The moderator still gets the plain words
    return {"candidates": [" ".join(words)], "unclear": True, "fallback": True}