import os

from dotenv import load_dotenv
from langchain_google_genai import ChatGoogleGenerativeAI

load_dotenv()

_llm = None


class LLMError(Exception):
    pass


def get_llm():
    global _llm
    if _llm is None:
        key = os.getenv("GEMINI_API_KEY")
        model = os.getenv("GEMINI_MODEL")
        if not key:
            raise LLMError("GEMINI_API_KEY is not set")
        if not model:
            raise LLMError("GEMINI_MODEL is not set")
        # max_retries=1: don't let a rate-limit error stall the live console for minutes.
        # If your installed version rejects this argument, delete it.
        thinking = os.getenv("GEMINI_THINKING", "low").strip().lower()
        options = {}
        if thinking.lstrip("-").isdigit():
            options["thinking_budget"] = int(thinking)    # Gemini 2.5: 0 = off
        elif thinking not in ("", "none"):
            options["reasoning_effort"] = thinking        # Gemini 3+: low / medium / high
        _llm = ChatGoogleGenerativeAI(model=model, api_key=key, max_retries=1, **options)
    return _llm