"""Fingerspelled letters -> one Devanagari word.

Writing rules
    consonant + vowel        vowel sign on the consonant          क + आ -> का
    consonant + अ            nothing added (the inherent a)       क + अ -> क
    consonant + consonant    both keep their inherent a           न + म -> नम
    consonant + join + cons. conjunct with the halant             क + join + ष -> क्ष, स + join + त -> स्त
    vowel at the start, or after another vowel: the independent letter (अ आ इ ...)
    अं / अः after a syllable: anusvara / visarga on it             क + आ + अं -> कां

Choosing the letters
    Every letter clip comes with the model's top 3 guesses. A beam search tries the combinations and,
    between two consonants that were not joined, also tries a conjunct (so नमस्ते can be found without a
    join). The score is the sum of the log-probabilities; a word found in the Nepali word list gets a bonus,
    and a conjunct nobody asked for is only kept if it makes a real word.
    If no combination is a real word, the most likely spelling is returned and marked unverified,
    which is what names need.
"""

import bisect
import math
from functools import lru_cache
from pathlib import Path

from app.sentence.lexicon import CONSONANTS, HALANT, MODIFIERS, VOWELS, WORDS, SPELLED_WORDS

WORDLIST_PATH = Path(__file__).resolve().parents[2] / "sign_model" / "nepali_words.txt"

BEAM_WIDTH = 12
WORD_BONUS = math.log(20.0)          # a real word may beat a spelling about 20 times more likely
AUTO_CONJUNCT = math.log(0.25)       # cost of a conjunct the signer did not ask for
OFF_LIST_PREFIX = math.log(0.5)      # small cost per letter once the spelling leaves every known word
MIN_PROB = 1e-4


class WordList:
    """A sorted list of words, for exact and prefix look-ups."""

    def __init__(self, words=()):
        self.words = sorted({w.strip() for w in words if w and w.strip()})
        self._set = set(self.words)

    def __contains__(self, word):
        return word in self._set

    def __len__(self):
        return len(self.words)

    def has_prefix(self, prefix):
        i = bisect.bisect_left(self.words, prefix)
        return i < len(self.words) and self.words[i].startswith(prefix)

    @classmethod
    def load(cls, path=WORDLIST_PATH):
        words = [entry["ne"] for entry in WORDS.values()] + list(SPELLED_WORDS)
        path = Path(path)
        if path.exists():
            with path.open(encoding="utf-8-sig") as file:
                for line in file:
                    # one word per line; Hunspell .dic lines ("शब्द/12") and counts ("शब्द 42") also work
                    word = line.split("/")[0].split()[0] if line.strip() else ""
                    if word and not word.isdigit() and not word.startswith("#"):
                        words.append(word)
        return cls(words)


@lru_cache(maxsize=1)
def default_wordlist():
    return WordList.load()


def is_consonant(label):
    return label in CONSONANTS


def is_vowel(label):
    return label in VOWELS


def compose(letters, joins=frozenset()):
    """Write a letter sequence as Devanagari.

    letters  list of class names (KA, AA, ...)
    joins    indexes i where a halant goes between letters[i-1] and letters[i]
    Returns (text, notes). Joins that cannot apply (not between two consonants) are ignored with a note.
    """
    out, notes = [], []
    prev = None                     # "C" consonant waiting for a vowel, "V" syllable finished, None at start
    for i, label in enumerate(letters):
        if is_consonant(label):
            if i in joins:
                if prev == "C":
                    out.append(HALANT)
                else:
                    notes.append(f"join before {CONSONANTS[label]} ignored: it must come between two consonants")
            out.append(CONSONANTS[label])
            prev = "C"
        elif is_vowel(label):
            if i in joins:
                notes.append(f"join before {VOWELS[label][0]} ignored: it must come between two consonants")
            independent, sign = VOWELS[label]
            if label in MODIFIERS and prev in ("C", "V"):
                out.append(sign)                        # anusvara / visarga on the syllable before
                prev = "V"
            elif prev == "C":
                out.append(sign)                        # vowel sign (nothing for अ)
                prev = "V"
            else:
                out.append(independent)
                prev = "V"
        else:
            notes.append(f"{label!r} is not a letter class")
    return "".join(out), notes


def _candidates(unit):
    """[(label, prob)] letter guesses of one clip, most likely first, words removed."""
    found = []
    for item in unit.get("top3") or [{"label": unit["label"], "conf": unit.get("conf", 1.0)}]:
        label, conf = item.get("label"), float(item.get("conf") or 0.0)
        if label in CONSONANTS or label in VOWELS:
            found.append((label, max(conf, MIN_PROB)))
    if not found and (unit["label"] in CONSONANTS or unit["label"] in VOWELS):
        found.append((unit["label"], max(float(unit.get("conf", 1.0)), MIN_PROB)))
    return found


def spell(units, wordlist=None, beam_width=BEAM_WIDTH):
    """Best Devanagari word for a run of letter clips.

    units: [{"label", "conf", "top3": [{"label", "conf"}], "join_before": bool}]
    Returns {"text", "verified", "letters", "score", "alternatives", "notes", "confidence"}.
    """
    wordlist = wordlist if wordlist is not None else default_wordlist()
    use_prefix = len(wordlist) > 200           # prefix checks only mean something with a real list
    options = [_candidates(u) for u in units]
    if not units or any(not o for o in options):
        return None

    # state: (score, letters tuple, joins frozenset, auto-joins frozenset, min prob)
    beam = [(0.0, (), frozenset(), frozenset(), 1.0)]
    for i, (unit, choices) in enumerate(zip(units, options)):
        forced = bool(unit.get("join_before"))
        grown = []
        for score, letters, joins, auto, low in beam:
            for label, prob in choices:
                after_consonant = bool(letters) and is_consonant(letters[-1]) and is_consonant(label)
                plans = [(joins | {i}, auto, 0.0)] if forced and after_consonant else [(joins, auto, 0.0)]
                if after_consonant and not forced:
                    plans.append((joins | {i}, auto | {i}, AUTO_CONJUNCT))
                for new_joins, new_auto, cost in plans:
                    new_letters = letters + (label,)
                    new_score = score + math.log(prob) + cost
                    if use_prefix:
                        text, _ = compose(new_letters, new_joins)
                        if not wordlist.has_prefix(text):
                            new_score += OFF_LIST_PREFIX
                    grown.append((new_score, new_letters, new_joins, new_auto, min(low, prob)))
        grown.sort(key=lambda s: -s[0])
        beam = grown[:beam_width]

    finals = {}
    for score, letters, joins, auto, low in beam:
        text, notes = compose(letters, joins)
        verified = text in wordlist
        if auto and not verified:
            continue                            # an unrequested conjunct must make a real word
        total = score + (WORD_BONUS if verified else 0.0)
        if text not in finals or total > finals[text]["score"]:
            finals[text] = {"text": text, "verified": verified, "letters": list(letters),
                            "joins": sorted(joins), "score": total, "notes": notes, "confidence": low}

    ranked = sorted(finals.values(), key=lambda f: -f["score"])
    if not ranked:                              # cannot happen unless every option was an auto-join
        text, notes = compose([o[0][0] for o in options],
                              {i for i, u in enumerate(units) if u.get("join_before")})
        ranked = [{"text": text, "verified": text in wordlist, "letters": [o[0][0] for o in options],
                   "joins": [], "score": 0.0, "notes": notes,
                   "confidence": min(o[0][1] for o in options)}]
    best = ranked[0]
    best["alternatives"] = [r["text"] for r in ranked[1:4]]
    return best
