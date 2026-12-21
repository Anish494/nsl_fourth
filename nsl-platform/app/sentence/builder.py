"""Recognised units (signed words and fingerspelled letters) -> one Nepali sentence.

Pipeline
    1. Clean       Clips below the noise level are dropped. Uncertain clips (not accepted by the
                   confidence/margin rule) stay in place, marked, with their alternatives.
    2. Group       Letters are collected into fingerspelled words. A run ends at a signed word, a
                   "space" marker, or a pause longer than LETTER_GAP seconds between letters.
                   While spelling, a clip read as a word whose top 3 also has a letter is taken as that
                   letter (र read as राम्रो in the middle of म-ए-र-ओ), and the same letter twice in a row
                   with almost no gap is one letter seen twice (the hand settling into the shape).
    3. Spell       Each run becomes one Devanagari word (letters.spell: beam search + word list).
    4. Build       Mode "direct": the Nepali words in signing order (verbs in dictionary form).
                   Mode "rule": subject-object-verb order, verb conjugated for the subject and tense,
                   ले / लाई / मा where Nepali needs them, a copula for states and questions.
    5. Check       The rule sentence is only used when every signed word fits a known pattern.
                   Otherwise the direct sentence is returned and the reason is noted. The rule mode
                   never adds a content word that was not signed (no "need", "want", "please").

Options (picked on screen; "auto" lets the builder decide)
    mode     rule | direct
    subject  auto | 1sg (म) | 1pl (हामी) | 2 (तिमी) | hon (तपाईं) | 3sg (ऊ) | 3f (उनी, she) | 3m (उनी, he)
    tense    auto | present | past | future      auto: past with हिजो, otherwise present
    mood     auto | statement | question | request
"""

from app.sentence import conjugate
from app.sentence.letters import default_wordlist, spell
from app.sentence.lexicon import (
    ADJECTIVE, ANSWER, GREETING, LETTER, NOUN, PERSON, PLACE, QUESTION, SYMPTOM, TIME, UNKNOWN, VERB,
    WORD, WORDS, canonical, display, entry_for_spelled, kind_of,
)

NOISE = 0.20            # below this a clip is dropped as noise
LETTER_GAP = 2.0        # a pause this long between letters always ends a fingerspelled word
SOFT_GAP = 0.8          # a pause this long MAY end a word: the word list decides (म|घर vs मेरो)
SPLIT_COST = -2.3       # log-cost of starting a new word at a soft pause (log 0.1)
REPEAT_GAP = 0.5        # the same letter again within this gap is one letter seen twice
WORD_IN_SPELLING = 0.85 # a "word" between letters below this confidence may be a letter, if its top 3 has one
UNSURE_FACTOR = 0.85    # sentence confidence factor when a word is uncertain or a spelling is unverified

MODES = ("rule", "direct")
SUBJECTS = ("auto",) + conjugate.AGREEMENTS
TENSES = ("auto",) + conjugate.TENSES
MOODS = ("auto", "statement", "question", "request")

PICKED_PRONOUN = {
    "1sg": ("म", "मैले", "मलाई"), "1pl": ("हामी", "हामीले", "हामीलाई"), "2": ("तिमी", "तिमीले", "तिमीलाई"),
    "hon": ("तपाईं", "तपाईंले", "तपाईंलाई"), "3sg": ("ऊ", "उसले", "उसलाई"),
    "3f": ("उनी", "उनले", "उनलाई"), "3m": ("उनी", "उनले", "उनलाई"),
}
FIRST_PERSON = {"1sg", "1pl"}


class CannotBuild(Exception):
    """The rule mode has no pattern for these words; the direct sentence is used instead."""


# ── Step 1-3: units -> tokens ────────────────────────────────
def _num(value, default=None):
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _clean_unit(raw, index):
    if not isinstance(raw, dict):
        return None
    kind = raw.get("kind")
    if kind in ("join", "space"):
        return {"kind": kind, "id": str(raw.get("id", index))}
    if kind == "spelled":
        # A fingerspelled word the signer already fixed in the review (one of the offered spellings)
        text = raw.get("text")
        if not isinstance(text, str) or not text.strip():
            return None
        return {"kind": "spelled", "id": str(raw.get("id", index)), "text": text.strip(),
                "conf": max(0.0, min(1.0, _num(raw.get("conf"), 1.0)))}
    label = canonical(raw.get("label"))
    if not isinstance(label, str) or not label:
        return None
    top3 = []
    for item in raw.get("top3") or []:
        if isinstance(item, dict) and isinstance(item.get("label"), str):
            top3.append({"label": canonical(item["label"]), "conf": _num(item.get("conf"), 0.0)})
    conf = _num(raw.get("conf"), None)
    if conf is None:
        conf = next((t["conf"] for t in top3 if t["label"] == label), 1.0)
    return {
        "kind": kind_of(label),
        "id": str(raw.get("id", index)),
        "label": label,
        "conf": max(0.0, min(1.0, conf)),
        "top3": top3,
        "accepted": bool(raw.get("accepted", True)),
        "t0": _num(raw.get("t0")),
        "t1": _num(raw.get("t1")),
    }


def _word_token(unit):
    label = unit["label"]
    entry = WORDS.get(label)
    alternatives = [
        {"label": t["label"], "text": display(t["label"]), "conf": round(t["conf"], 3)}
        for t in unit["top3"] if t["label"] != label and kind_of(t["label"]) == WORD
    ]
    return {
        "id": unit["id"], "kind": "word", "label": label,
        "text": entry["ne"] if entry else label,
        "entry": {**entry, "label": label} if entry else None,
        "conf": unit["conf"],
        "uncertain": not unit["accepted"],
        "alternatives": alternatives,
        "unit_ids": [unit["id"]],
    }


def _spelled_token(run, wordlist):
    result = spell(run, wordlist)
    entry = entry_for_spelled(result["text"])
    return {
        "id": run[0]["id"], "kind": "spelled", "label": None,
        "text": result["text"],
        "entry": entry,
        "conf": result["confidence"],
        "uncertain": not result["verified"],
        "verified": result["verified"],
        "letters": result["letters"],
        "alternatives": [{"label": None, "text": t, "conf": None} for t in result["alternatives"]],
        "unit_ids": [u["id"] for u in run],
        "notes": result["notes"],
    }


def _segment(run, wordlist, max_cuts=6):
    """Split a run of letters into words at soft pauses, where that gives real words.

    Signers pause between letters of one word too, so a pause alone can't decide. Every combination of cuts at
    pauses of SOFT_GAP or more is spelled; each piece that is a real word earns spell()'s word bonus and every
    cut costs SPLIT_COST. So म-(pause)-घ-र becomes म | घर, and म-(pause)-ए-(pause)-र-ओ stays मेरो.
    """
    if not run:
        return []
    soft = [i for i in range(1, len(run))
            if not run[i].get("join_before") and _gap(run[i - 1], run[i]) is not None
            and _gap(run[i - 1], run[i]) >= SOFT_GAP][:max_cuts]
    best, best_score = [run], None
    for mask in range(1 << len(soft)):
        cuts = [soft[k] for k in range(len(soft)) if mask >> k & 1]
        edges = [0] + cuts + [len(run)]
        pieces = [run[a:b] for a, b in zip(edges[:-1], edges[1:])]
        results = [spell(piece, wordlist) for piece in pieces]
        if any(r is None for r in results):
            continue
        score = sum(r["score"] for r in results) + SPLIT_COST * len(cuts)
        if best_score is None or score > best_score:
            best, best_score = pieces, score
    return best


def _fixed_spelling(unit, wordlist):
    return {
        "id": unit["id"], "kind": "spelled", "label": None, "text": unit["text"],
        "entry": entry_for_spelled(unit["text"]), "conf": unit["conf"],
        "uncertain": False, "verified": unit["text"] in wordlist, "letters": None,
        "alternatives": [], "unit_ids": [unit["id"]],
    }


def _gap(a, b):
    """Seconds between the end of clip a and the start of clip b (None if unknown)."""
    if a is None or b is None or a.get("t1") is None or b.get("t0") is None:
        return None
    return b["t0"] - a["t1"]


def _as_letter(unit):
    """The unit read as its most likely letter, if its top 3 has one."""
    letters = [t for t in unit["top3"] if kind_of(t["label"]) == LETTER]
    if not letters:
        return None
    best = max(letters, key=lambda t: t["conf"])
    return {**unit, "kind": LETTER, "label": best["label"], "conf": best["conf"], "top3": letters,
            "accepted": True, "was": unit["label"]}


def _spelling_context(units, noise, letter_gap, notes):
    """Fix the two mistakes the recogniser makes while someone fingerspells."""
    signs = [i for i, u in enumerate(units) if u["kind"] not in ("join", "space", "spelled") and u["conf"] >= noise]

    def near_letter(i, step):
        k = signs.index(i) + step
        if not 0 <= k < len(signs):
            return False
        j = signs[k]
        other = units[j]
        gap = _gap(units[i], other) if step > 0 else _gap(other, units[i])
        between = units[min(i, j) + 1:max(i, j)]
        return other["kind"] == LETTER and not any(b["kind"] == "space" for b in between) \
            and (gap is None or gap < letter_gap)

    # 1. a doubtful word between letters -> the letter in its top 3
    for _ in range(2):                                  # twice, so two such clips in a row are both fixed
        for i in signs:
            unit = units[i]
            if unit["kind"] == WORD and unit["conf"] < WORD_IN_SPELLING and (near_letter(i, -1) or near_letter(i, 1)):
                letter = _as_letter(unit)
                if letter:
                    units[i] = letter
                    notes.append(f"{display(unit['label'])} read as the letter {display(letter['label'])} (spelling)")

    # 2. the same letter twice with almost no gap -> one letter
    out, last = [], None
    for unit in units:
        if unit["kind"] == LETTER and unit["conf"] >= noise and last is not None and last["label"] == unit["label"]:
            gap = _gap(last, unit)
            if gap is not None and gap < REPEAT_GAP:
                last["t1"] = unit["t1"]
                last["conf"] = max(last["conf"], unit["conf"])
                notes.append(f"{display(unit['label'])} seen twice in a row, kept once")
                continue
        out.append(unit)
        if unit["kind"] == LETTER and unit["conf"] >= noise:
            last = unit
        elif unit["kind"] != LETTER and not (unit["kind"] not in ("join", "space", "spelled") and unit["conf"] < noise):
            last = None                                 # a word, a marker or a fixed spelling breaks the pair
    return out


def tokenize(units, wordlist=None, noise=NOISE, letter_gap=LETTER_GAP):
    """Signing-order tokens, plus the number of clips dropped as noise and any notes."""
    wordlist = wordlist if wordlist is not None else default_wordlist()
    tokens, run, notes, dropped = [], [], [], 0
    join_next = False

    def close_run():
        nonlocal run
        for piece in _segment(run, wordlist):
            tokens.append(_spelled_token(piece, wordlist))
            notes.extend(tokens[-1].pop("notes"))
        run = []

    cleaned = [u for u in (_clean_unit(raw, index) for index, raw in enumerate(units or [])) if u is not None]
    cleaned = _spelling_context(cleaned, noise, letter_gap, notes)

    for unit in cleaned:
        if unit["kind"] == "space":
            close_run()
            join_next = False
            continue
        if unit["kind"] == "join":
            join_next = True
            continue
        if unit["kind"] == "spelled":
            close_run()
            join_next = False
            tokens.append(_fixed_spelling(unit, wordlist))
            continue
        if unit["conf"] < noise:
            dropped += 1
            continue

        if unit["kind"] == LETTER:
            if run and unit["t0"] is not None and run[-1]["t1"] is not None \
                    and unit["t0"] - run[-1]["t1"] >= letter_gap and not join_next:
                close_run()
            unit["join_before"] = join_next
            join_next = False
            run.append(unit)
            continue

        close_run()
        join_next = False
        if unit["kind"] == UNKNOWN:
            notes.append(f"class {unit['label']!r} is not in the lexicon; shown as it is")
        tokens.append(_word_token(unit))

    close_run()
    return tokens, dropped, notes


# ── Step 4a: direct sentence ─────────────────────────────────
def direct_sentence(tokens, question=False):
    words = [t["text"] for t in tokens if t["text"]]
    if not words:
        return ""
    question = question or any((t["entry"] or {}).get("pos") == QUESTION for t in tokens)
    return " ".join(words) + ("?" if question else "।")


# ── Step 4b: rule sentence ───────────────────────────────────
def _pos(token):
    entry = token["entry"]
    if entry is None:
        return NOUN                       # unknown classes and unknown spelled words act as nouns
    return entry["pos"]


def _join(parts):
    parts = [p for p in parts if p]
    if len(parts) <= 2:
        return " र ".join(parts)
    return ", ".join(parts[:-1]) + " र " + parts[-1]


def _coordinate(people, case):
    """Several people as one phrase, with the case marker on the last one: 'म र आमाले'."""
    forms = [p["ne"] for p in people[:-1]]
    last = people[-1]
    forms.append(last["ne"] if case == "nom" else last[case])
    return _join(forms)


def _agreement(people):
    if len(people) == 1:
        return people[0]["agr"]
    agrs = {p["agr"] for p in people}
    if agrs & FIRST_PERSON:
        return "1pl"
    if "hon" in agrs:
        return "hon"
    if "2" in agrs:
        return "2"
    return "3m"


def _negation_target(tokens, predicates):
    """Index of the predicate that a following (or preceding) "No" negates, or None."""
    nos = [i for i, t in enumerate(tokens) if t["label"] == "No"]
    if not nos:
        return None
    if not predicates:
        raise CannotBuild("“No” with nothing to negate")
    no = nos[0]
    before = [p for p in predicates if p < no]
    return before[-1] if before else predicates[0]


def rule_sentence(tokens, subject="auto", tense="auto", mood="auto"):
    """(text, info) for the rule mode. Raises CannotBuild when the words fit no pattern."""
    info = {"notes": []}
    note = info["notes"].append

    # Repeated signs in a row (a long sign cut twice) count once
    toks = [t for i, t in enumerate(tokens)
            if not (i and t["label"] and t["label"] == tokens[i - 1]["label"])]
    if len(toks) < len(tokens):
        note("a repeated sign was counted once")

    # Interjections at the start: नमस्ते, हो, and होइन when nothing after it can be negated
    lead = []
    while toks:
        first = toks[0]["label"]
        if first in ("Namaste", "Yes") or (first == "No" and not _has_predicate(toks[1:])):
            lead.append(toks.pop(0)["text"])
        else:
            break
    if not toks:
        if not lead:
            raise CannotBuild("nothing to say")
        info.update(tense=None, mood="statement", subject=None)
        return ", ".join(lead) + "।", info
    if any(t["label"] in ("Namaste", "Yes") for t in toks):
        raise CannotBuild("नमस्ते or हो in the middle of a sentence")

    # Possessives (मेरो घर): the owner word belongs to the next thing or place. With no other subject,
    # the owner is also who acts (मेरो घर जानु -> म मेरो घर जान्छु).
    implied = None
    merged = []
    for i, t in enumerate(toks):
        owner = (t["entry"] or {}).get("possessive")
        if owner is None:
            merged.append(t)
            continue
        nxt = toks[i + 1] if i + 1 < len(toks) else None
        if nxt is None or _pos(nxt) not in (NOUN, PLACE) or (nxt["entry"] or {}).get("adverb"):
            raise CannotBuild(f"“{t['text']}” is not followed by a thing or place")
        nxt["text"] = f"{t['text']} {nxt['text']}"
        if nxt["entry"]:
            nxt["entry"] = {**nxt["entry"], "ne": nxt["text"]}
        implied = implied or owner
    if len(merged) < len(toks):
        toks = merged
        if not any(_pos(t) == PERSON for t in toks) and subject == "auto" and implied:
            subject = implied
            note("the subject comes from the possessive word")

    groups = {pos: [] for pos in (PERSON, NOUN, PLACE, TIME, QUESTION, VERB, ADJECTIVE, SYMPTOM, GREETING, ANSWER)}
    for i, t in enumerate(toks):
        groups[_pos(t)].append((i, t))

    verbs = groups[VERB]
    if len(verbs) > 1:
        raise CannotBuild("more than one verb")
    predicates = [i for i, t in enumerate(toks) if _pos(t) in (VERB, ADJECTIVE, SYMPTOM)]
    neg_at = _negation_target(toks, predicates) if groups[ANSWER] else None
    questions = [t["entry"] for _, t in groups[QUESTION]]
    if len(questions) > 1:
        raise CannotBuild("more than one question word")
    question = questions[0] if questions else None

    # Tense
    if tense == "auto":
        tense = "past" if any(t["entry"].get("tense") == "past" for _, t in groups[TIME]) else "present"
    info["tense"] = tense

    # Mood
    verb = verbs[0][1]["entry"] if verbs else None
    mood_picked = mood != "auto"
    if not mood_picked:
        mood = "question" if question is not None else "statement"
    elif mood == "request" and question is not None:
        mood = "question"
        note("a sentence with a question word is a question, not a request")
    info["mood"] = mood

    # People: the picked pronoun replaces signed pronouns; others stay
    people = [t["entry"] for _, t in groups[PERSON]]
    if subject != "auto":
        nom, erg, dat = PICKED_PRONOUN[subject]
        picked = {"ne": nom, "erg": erg, "dat": dat, "agr": subject, "pos": PERSON, "pronoun": True}
        kept = [p for p in people if not p.get("pronoun")]
        if len(kept) < len(people):
            note("the picked subject replaced the signed pronoun")
        people = [picked] + kept

    things = [t["text"] for _, t in groups[NOUN]]

    # A fingerspelled word that is not a known word and opens the sentence is usually a name: the subject.
    # Only when nobody else is the subject and the verb does not need it as its object
    # (राम आउनु -> राम आउनुहुन्छ, but किताब पढ्नु -> किताब पढ्छु).
    first = toks[0]
    if not people and verb is not None and not verb.get("help") and first["kind"] == "spelled" \
            and first["entry"] is None and (verb["transitive"] is not True or len(things) >= 2):
        things.remove(first["text"])
        people = [{"ne": first["text"], "erg": first["text"] + "ले", "dat": first["text"] + "लाई",
                   "agr": "hon", "pos": PERSON, "pronoun": False}]
        note(f"the fingerspelled word {first['text']} was read as the subject (a name)")

    # "Come" and "go" take no object: a thing signed with them is what comes or goes (एम्बुलेन्स आउँछ)
    if verb is not None and verb["transitive"] is False and things:
        if people or len(things) > 1:
            raise CannotBuild("a thing with “come” or “go” besides the person who moves")
        name = things.pop()
        people = [{"ne": name, "erg": name + "ले", "dat": name + "लाई", "agr": "3sg", "pos": PERSON, "pronoun": False}]
    if verb is not None and verb.get("help") and things:
        raise CannotBuild("“help” with a thing")
    places = [t["entry"] for _, t in groups[PLACE]]
    times = [t["text"] for _, t in groups[TIME]]
    states = [t["entry"] for _, t in groups[ADJECTIVE]]
    symptoms = [t["entry"] for _, t in groups[SYMPTOM]]
    end = "?" if mood == "question" else "।"

    # ── No verb, no state: questions with a copula, or a fixed phrase
    if verb is None and not states and not symptoms:
        return _verbless_question(question, people, things, places, times, mood, info)

    if question is not None and verb is None:
        raise CannotBuild("a question word with a state or symptom")

    negative_verb = neg_at is not None and _pos(toks[neg_at]) == VERB
    negative_state = neg_at is not None and _pos(toks[neg_at]) in (ADJECTIVE, SYMPTOM)

    # ── Who does what. "Help" may have a second person: the one who is helped (लाई)
    beneficiary = None
    if verb is not None and verb.get("help"):
        if len(people) > 2:
            raise CannotBuild("too many people for “help”")
        if len(people) == 2:
            people, beneficiary = [people[0]], people[1]
        elif not mood_picked and question is None and _help_is_request(people):
            # "Help" alone, or "I Help": a call for help ("help me"), not "I help someone"
            mood = info["mood"] = "request"
            if people:
                beneficiary, people = people[0], []
            note("“help” with only the signer was read as a request (मद्दत गर्नुहोस्); pick “statement” to change it")
        elif mood == "request" and len(people) == 1 and people[0]["agr"] in FIRST_PERSON:
            beneficiary, people = people[0], []

    if question is not None and question["label"] == "Who" and verb is not None and not people:
        people = [{"ne": "को", "erg": "कसले", "dat": "कसलाई", "agr": "3sg", "pos": PERSON, "pronoun": True}]
        question = None                     # को is the subject now, not a separate word

    agr = _agreement(people) if people else None

    if mood == "request":
        if verb is None:
            raise CannotBuild("a request needs a verb")
        if people and (len(people) > 1 or people[0]["agr"] in FIRST_PERSON | {"3sg", "3f", "3m", "2"}):
            note("a request is made to तपाईं; with this subject the sentence stays a statement")
            mood = info["mood"] = "statement"

    clauses = []

    # ── State clauses (symptoms and adjectives), said before the action
    if symptoms or states:
        state_agr = agr or "3sg"
        subject_shown = False
        if symptoms:
            who = _coordinate(people, "dat") if people else ""
            parts = [conjugate.symptom_predicate(s, tense, negative_state) for s in symptoms]
            clauses.append(" ".join(x for x in (who, *times, _join(parts)) if x))
            subject_shown = bool(people)
        if states:
            who = "" if subject_shown else (_coordinate(people, "nom") if people else "")
            words = _join([s["ne"] for s in states])
            copula = conjugate.copula(state_agr, tense, negative_state, "chha")
            clause = " ".join(x for x in (who, *([] if clauses else times), words, copula) if x)
            clauses.append(clause)
            if not people:
                note("no subject signed: the state is said about a third person (pick a subject to change it)")
        if things and verb is None:
            raise CannotBuild("a thing with a state but no verb")

    # ── Action clause
    if verb is not None:
        transitive = verb["transitive"] is True or (verb["transitive"] == "object" and bool(things))
        request = mood == "request"
        if request:
            form = conjugate.verb_form(verb, "hon", "present", negative_verb, request=True)
        else:
            form = conjugate.verb_form(verb, agr or "1sg", tense, negative_verb)
            if not people:
                note("no subject signed: the verb is for म (the signer); pick a subject to change it")

        words = []
        vocative = None
        if people and not clauses:
            if request:
                if people[0]["agr"] == "hon" and not people[0].get("pronoun"):
                    vocative = people[0]["ne"]            # "डाक्टर, यहाँ आउनुहोस्।"
                else:
                    words.append(people[0]["ne"])          # "तपाईं यहाँ आउनुहोस्।"
            else:
                case = "erg" if (tense == "past" and transitive) else "nom"
                words.append(_coordinate(people, case))
        if not clauses:
            words += times
        if question is not None:
            words.append(question["ne"])
        if beneficiary is not None:
            words.append(beneficiary["dat"])
        for place in places:
            marker = "" if (place["adverb"] or verb.get("motion")) else "मा"
            words.append(place["ne"] + marker)
        words += things
        words.append(form)
        clause = " ".join(words)
        clauses.append(f"{vocative}, {clause}" if vocative else clause)
    elif places or things:
        raise CannotBuild("a place or thing with no verb to attach it to")

    if not clauses:
        raise CannotBuild("no predicate")

    text = _join(clauses) + end
    if lead:
        text = ", ".join(lead) + ", " + text
    info.update(subject=agr, mood=mood)
    return text, info


def _has_predicate(tokens):
    return any(_pos(t) in (VERB, ADJECTIVE, SYMPTOM, QUESTION) for t in tokens)


def _help_is_request(people):
    return not people or (len(people) == 1 and people[0]["agr"] in FIRST_PERSON)


def _verbless_question(question, people, things, places, times, mood, info):
    """Questions without a verb, and the one fixed phrase (कति बज्यो?)."""
    if question is None:
        if things == ["समय"] and not people and not places and mood == "question":
            info["mood"] = "question"
            return "कति बज्यो?", info
        raise CannotBuild("no verb, state or question word")
    info["mood"] = "question"
    label = question["label"]
    if times:
        raise CannotBuild("a time word in a question without a verb")
    targets = [("person", p) for p in people] + [("thing", t) for t in things] + [("place", p) for p in places]

    if label == "What" and things == ["समय"] and not people and not places:
        return "कति बज्यो?", info
    if not targets:
        return f"{question['ne']}?", info
    if len(targets) > 1:
        raise CannotBuild("a question about more than one thing")

    kind, target = targets[0]
    if kind == "person":
        name, agr = target["ne"], target["agr"]
    elif kind == "place":
        name, agr = target["ne"], "3sg"
    else:
        name, agr = target, "3sg"

    if label == "Where":
        if kind == "place" and target["adverb"]:
            raise CannotBuild("“where” with यहाँ / बायाँ / दायाँ")
        return f"{name} कहाँ {conjugate.copula(agr, 'present', False, 'chha')}?", info
    if label == "Who" and kind == "person":
        return f"{name} को {conjugate.copula(agr, 'present', False, 'ho')}?", info
    if label == "What" and kind == "thing":
        return f"{name} के हो?", info
    raise CannotBuild(f"no pattern for {question['ne']} + {name}")


# ── Public entry point ───────────────────────────────────────
def build(units, options=None, wordlist=None, noise=NOISE, letter_gap=LETTER_GAP):
    """units: recognised clips and markers in signing order. Returns the sentence and its parts."""
    options = options or {}
    mode = options.get("mode", "rule") if options.get("mode") in MODES else "rule"
    subject = options.get("subject", "auto") if options.get("subject") in SUBJECTS else "auto"
    tense = options.get("tense", "auto") if options.get("tense") in TENSES else "auto"
    mood = options.get("mood", "auto") if options.get("mood") in MOODS else "auto"

    tokens, dropped, notes = tokenize(units, wordlist, noise, letter_gap)
    literal = direct_sentence(tokens, question=(mood == "question"))
    result = {
        "text": literal, "literal": literal, "mode": "direct", "fallback": False,
        "tense": None, "mood": None, "subject": None,
        "tokens": [{k: v for k, v in t.items() if k != "entry"} for t in tokens],
        "dropped": dropped, "notes": notes,
        "confidence": 0.0,
    }
    if not tokens:
        result["notes"].append("no usable signs")
        return result

    low = min(t["conf"] for t in tokens)
    unsure = any(t["uncertain"] for t in tokens)
    result["confidence"] = round(low * (UNSURE_FACTOR if unsure else 1.0), 3)

    if mode == "rule":
        try:
            text, info = rule_sentence(tokens, subject, tense, mood)
            result.update(text=text, mode="rule", tense=info.get("tense"), mood=info.get("mood"),
                          subject=info.get("subject"))
            result["notes"] += info["notes"]
        except CannotBuild as reason:
            if len(tokens) > 1:                 # a single word needs no grammar
                result["fallback"] = True
                result["notes"].append(f"kept the signed order: {reason}")
    return result
