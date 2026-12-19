"""Summaries and question answering over a meeting transcript, with Gemini."""
import re

from langchain_core.prompts import ChatPromptTemplate
from pydantic import BaseModel, Field

from app.llm import get_llm

RULES = """The transcript comes from a meeting held in Nepali Sign Language, speech and typing.
Sentences marked (sign) were composed from recognised signs, so their grammar may be simple.
Use only what the transcript says. Never invent names, dates, numbers or decisions.
Write in the same language as the transcript."""


def numbered(lines) -> str:
    """lines: [(speaker, source, text)] -> '[1] Sita (sign): ...'"""
    return "\n".join(f"[{i}] {s} ({src}): {t}" for i, (s, src, t) in enumerate(lines, 1))


# ---------- summaries ----------

INSTRUCTIONS = {
    "short": "Write a short summary of 2 to 3 sentences.",
    "detailed": "Write a detailed summary in a few short paragraphs, mentioning who said what where it matters.",
    "keypoints": "List the key points, one per line, each line starting with '• '.",
    "decisions": "List the decisions that were made, one per line, each starting with '• '. "
                 "If nothing was decided, answer exactly: No decisions were found in this transcript.",
}


class SummaryText(BaseModel):
    text: str


class ActionItem(BaseModel):
    task: str = Field(description="What has to be done, starting with a verb")
    person: str = Field(description="Who should do it; the speaker if nobody else is named")
    due: str | None = Field(description="The deadline exactly as said, or null if none was mentioned")
    line: int = Field(description="Number of the transcript line the task comes from")


class ActionItems(BaseModel):
    items: list[ActionItem]


def summarize(kind: str, lines) -> dict:
    """Returns {'text': ...} or {'items': [{task, person, due, line}]} with 1-based line numbers."""
    if kind == "actions":
        system = RULES + "\nExtract the action items: tasks someone agreed or was asked to do. Return an empty list if there are none."
        schema = ActionItems
    else:
        system = RULES + "\n" + INSTRUCTIONS[kind]
        schema = SummaryText
    prompt = ChatPromptTemplate.from_messages([("system", system), ("human", "Transcript:\n{transcript}")])
    result = (prompt | get_llm().with_structured_output(schema, method="json_schema")).invoke(
        {"transcript": numbered(lines)}
    )
    if kind == "actions":
        return {"items": [i.model_dump() for i in result.items if 1 <= i.line <= len(lines)]}
    return {"text": result.text.strip()}


# ---------- questions ----------

ASK_SYSTEM = RULES + """
Answer the question using only the numbered transcript lines below. They are the lines most related to the
question, in the order they were said.
After every claim, cite the line it comes from as [n].
If the lines do not answer the question, set insufficient to true and leave answer empty. Do not guess."""


class Answer(BaseModel):
    insufficient: bool
    answer: str = Field(description="The answer with [n] citations, or empty when insufficient")


def answer(question: str, lines) -> tuple[bool, str, list[int]]:
    """Returns (insufficient, answer text renumbered [1..], indexes into lines of the cited sources in order)."""
    prompt = ChatPromptTemplate.from_messages(
        [("system", ASK_SYSTEM), ("human", "Transcript lines:\n{transcript}\n\nQuestion: {question}")]
    )
    result = (prompt | get_llm().with_structured_output(Answer, method="json_schema")).invoke(
        {"transcript": numbered(lines), "question": question}
    )
    text = result.answer.strip()
    if result.insufficient or not text:
        return True, "", []

    # Renumber the citations so they run [1], [2], ... in order of first use, matching the sources list
    order: list[int] = []
    for n in re.findall(r"\[(\d+)\]", text):
        i = int(n) - 1
        if 0 <= i < len(lines) and i not in order:
            order.append(i)

    def renumber(match):
        i = int(match.group(1)) - 1
        return f"[{order.index(i) + 1}]" if i in order else ""

    return False, re.sub(r"\[(\d+)\]", renumber, text).strip(), order
