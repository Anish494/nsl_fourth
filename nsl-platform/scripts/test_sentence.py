"""Checks for the sentence builder, the letter composer and the dynamic-window segmenter.

No model, camera or server needed. Run from nsl-platform:
    python -m scripts.test_sentence
"""

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.sentence.api_models import SentenceBuildOut, SentenceBuildRequest  # noqa: E402
from app.sentence import build, conjugate  # noqa: E402
from app.sentence.letters import WordList, compose, spell  # noqa: E402
from app.sentence.lexicon import CONSONANTS, VOWELS, WORDS, canonical, check_labels  # noqa: E402
from app.sign_engine.segmenter import SignSegmenter  # noqa: E402

failures = []


def check(name, got, expected):
    ok = got == expected
    print(f"{'PASS' if ok else 'FAIL'}  {name}" + ("" if ok else f"\n      expected {expected!r}\n      got      {got!r}"))
    if not ok:
        failures.append(name)


def units(*items, conf=0.9, step=0.45):
    """'Read' -> one confident clip. ('Fever', .45, 'Cough', .3) -> an uncertain clip with alternatives.
    '+' join marker, '|' space marker, ('gap', seconds) adds a pause before the next clip."""
    out, t = [], 0.0
    for item in items:
        if item in ("+", "|"):
            out.append({"kind": "join" if item == "+" else "space"})
            continue
        if isinstance(item, tuple) and item[0] == "gap":
            t += item[1]
            continue
        if isinstance(item, tuple):
            top = [{"label": item[i], "conf": item[i + 1]} for i in range(0, len(item), 2)]
        else:
            top = [{"label": item, "conf": conf}]
        accepted = top[0]["conf"] >= 0.5 and (len(top) == 1 or top[0]["conf"] - top[1]["conf"] >= 0.2)
        out.append({"id": f"u{len(out)}", "label": top[0]["label"], "conf": top[0]["conf"], "top3": top,
                    "accepted": accepted, "t0": t, "t1": t + 0.3})
        t += step
    return out


def text(*items, **options):
    return build(units(*items), options)["text"]


# ── Lexicon ──────────────────────────────────────────────────
check("52 word signs", len(WORDS), 52)
check("36 consonants", len(CONSONANTS), 36)
check("12 vowels (+ RI if trained)", len([v for v in VOWELS if v != "RI"]), 12)
mapping = Path(__file__).resolve().parents[1] / "sign_model" / "class_mapping.json"
if mapping.exists():
    import json
    unknown = check_labels(json.loads(mapping.read_text(encoding="utf-8")))
    check("every class in class_mapping.json is known", unknown, [])

# ── Verb endings ─────────────────────────────────────────────
order = conjugate.AGREEMENTS
form = lambda label, tense, neg=False: [conjugate.verb_form(WORDS[label], a, tense, neg) for a in order]  # noqa: E731
check("पढ्नु present", form("Read", "present"), ["पढ्छु", "पढ्छौँ", "पढ्छौ", "पढ्नुहुन्छ", "पढ्छ", "पढ्छिन्", "पढ्छन्"])
check("पढ्नु past", form("Read", "past"), ["पढेँ", "पढ्यौँ", "पढ्यौ", "पढ्नुभयो", "पढ्यो", "पढिन्", "पढे"])
check("पढ्नु not, present", form("Read", "present", True),
      ["पढ्दिनँ", "पढ्दैनौँ", "पढ्दैनौ", "पढ्नुहुन्न", "पढ्दैन", "पढ्दिनन्", "पढ्दैनन्"])
check("पढ्नु not, past", form("Read", "past", True), ["पढिनँ", "पढेनौँ", "पढेनौ", "पढ्नुभएन", "पढेन", "पढिनन्", "पढेनन्"])
check("खानु present", form("Eat", "present"), ["खान्छु", "खान्छौँ", "खान्छौ", "खानुहुन्छ", "खान्छ", "खान्छिन्", "खान्छन्"])
check("खानु past", form("Eat", "past"), ["खाएँ", "खायौँ", "खायौ", "खानुभयो", "खायो", "खाइन्", "खाए"])
check("जानु past (stem ग)", form("Go", "past"), ["गएँ", "गयौँ", "गयौ", "जानुभयो", "गयो", "गइन्", "गए"])
check("जानु not, present", form("Go", "present", True), ["जाँदिनँ", "जाँदैनौँ", "जाँदैनौ", "जानुहुन्न", "जाँदैन", "जाँदिनन्", "जाँदैनन्"])
check("आउनु present", form("Come", "present"), ["आउँछु", "आउँछौँ", "आउँछौ", "आउनुहुन्छ", "आउँछ", "आउँछिन्", "आउँछन्"])
check("आउनु past (stem आ)", form("Come", "past"), ["आएँ", "आयौँ", "आयौ", "आउनुभयो", "आयो", "आइन्", "आए"])
check("future", form("Read", "future"), ["पढ्नेछु", "पढ्नेछौँ", "पढ्नेछौ", "पढ्नुहुनेछ", "पढ्नेछ", "पढ्नेछिन्", "पढ्नेछन्"])
check("गर्नु past uses the eyelash ra", conjugate.verb_form(WORDS["Help"], "3sg", "past"), "मद्दत गर्\u200dयो")
check("request", conjugate.verb_form(WORDS["Come"], "hon", request=True), "आउनुहोस्")
check("negative request", conjugate.verb_form(WORDS["Go"], "hon", request=True, negative=True), "नजानुहोस्")
check("copula", [conjugate.copula(a) for a in order], ["छु", "छौँ", "छौ", "हुनुहुन्छ", "छ", "छिन्", "छन्"])
check("copula past", [conjugate.copula(a, "past") for a in order],
      ["थिएँ", "थियौँ", "थियौ", "हुनुहुन्थ्यो", "थियो", "थिइन्", "थिए"])

# ── Letters ──────────────────────────────────────────────────
check("क + आ", compose(["KA", "AA"])[0], "का")
check("क + अ", compose(["KA", "A"])[0], "क")
check("न म", compose(["NAA", "MA"])[0], "नम")
check("join makes a conjunct", compose(["D_SHA", "TAA", "E"], {1})[0], "स्ते")
check("vowel at the start", compose(["A", "NAA", "I", "T_SHA"])[0], "अनिश")
check("vowel after a vowel", compose(["KA", "AA", "I"])[0], "काइ")
check("anusvara", compose(["KA", "AA", "AM"])[0], "कां")
check("र + join + क = reph", compose(["KA", "RA", "KA"], {2})[0], "कर्क")
check("join before a vowel is ignored", compose(["KA", "AA"], {1})[1] != [], True)

words = WordList(["नमस्ते", "राम", "कमल", "सन्तोष", "अनिश"])
spelled = lambda *items: spell([u for u in units(*items)], words)  # noqa: E731
check("नमस्ते without a join (word list)", spelled("NAA", "MA", "D_SHA", "TAA", "E")["text"], "नमस्ते")
check("सन्तोष without a join", spelled("D_SHA", "NAA", "TAA", "O", "M_SHA")["text"], "सन्तोष")
check("top-3 letters fixed by the word list",
      spelled(("RA", .5, "LA", .4), "AA", ("MA", .45, "BHA", .4))["text"], "राम")
check("a name not in the list stays as spelled", spelled("D_SHA", "AA", "MA")["text"], "साम")
check("…and is marked unverified", spelled("D_SHA", "AA", "MA")["verified"], False)
check("no conjunct is invented for an unknown word", spelled("KA", "MA", "D_SHA", "TAA")["text"], "कमसत")

# ── Sentences (rule mode) ────────────────────────────────────
cases = [
    (("I or Me", "Book", "Read"), {}, "म किताब पढ्छु।"),
    (("I or Me", "Yesterday", "Book", "Read"), {}, "मैले हिजो किताब पढेँ।"),          # ergative in the past
    (("Mother", "Tomorrow", "Hospital", "Go"), {}, "आमा भोलि अस्पताल जानुहुन्छ।"),
    (("She", "Home", "Read"), {}, "उनी घरमा पढ्छिन्।"),                               # place + मा
    (("You", "Where", "Go"), {}, "तपाईं कहाँ जानुहुन्छ?"),
    (("Where", "Doctor"), {}, "डाक्टर कहाँ हुनुहुन्छ?"),
    (("Where", "Hospital"), {}, "अस्पताल कहाँ छ?"),
    (("Who", "She"), {}, "उनी को हुन्?"),
    (("What", "Time"), {}, "कति बज्यो?"),
    (("Who", "Come"), {}, "को आउँछ?"),
    (("I or Me", "Fever"), {}, "मलाई ज्वरो आएको छ।"),
    (("Mother", "Fever", "Cough"), {}, "आमालाई ज्वरो आएको छ र खोकी लागेको छ।"),
    (("I or Me", "Yesterday", "Sick"), {}, "म हिजो बिरामी थिएँ।"),
    (("Mother", "Sick", "No"), {}, "आमा बिरामी हुनुहुन्न।"),
    (("I or Me", "Go", "No"), {}, "म जाँदिनँ।"),
    (("Help",), {}, "मद्दत गर्नुहोस्।"),
    (("I or Me", "Help"), {}, "मलाई मद्दत गर्नुहोस्।"),
    (("I or Me", "Mother", "Help"), {}, "म आमालाई मद्दत गर्छु।"),
    (("I or Me", "Mother", "Home", "Go"), {}, "म र आमा घर जान्छौँ।"),
    (("I or Me", "Fever", "Hospital", "Go"), {}, "मलाई ज्वरो आएको छ र अस्पताल जान्छु।"),
    (("Namaste", "I or Me", "Home", "Go"), {}, "नमस्ते, म घर जान्छु।"),
    (("Yes",), {}, "हो।"),
    (("Doctor", "Come", "Here"), {"mood": "request"}, "डाक्टर, यहाँ आउनुहोस्।"),
    (("Come", "Here"), {"mood": "request"}, "यहाँ आउनुहोस्।"),
    (("You", "Home", "Go"), {"mood": "question"}, "तपाईं घर जानुहुन्छ?"),
    (("Read",), {"subject": "3f", "tense": "past"}, "उनले पढिन्।"),
    (("I or Me", "Go"), {"tense": "future"}, "म जानेछु।"),
    (("I or Me", "Book", "Read"), {"mode": "direct"}, "म किताब पढ्नु।"),
    (("MA", "|", "GHA", "RA", "Go"), {}, "म घर जान्छु।"),                             # fingerspelled pronoun
    (("MA", ("gap", 1.2), "GHA", "RA", "Go"), {}, "म घर जान्छु।"),                    # a pause splits words
    (("RA", "AA", "MA", "Come"), {}, "राम आउनुहुन्छ।"),                               # a spelled name is the subject
    (("RA", "AA", "MA", "Yesterday", "Book", "Read"), {}, "रामले हिजो किताब पढ्नुभयो।"),
    (("KA", "I", "TAA", "AA", "BA", "Read"), {}, "किताब पढ्छु।"),                      # …but a spelled object stays one
    (("Ambulance", "Come"), {}, "एम्बुलेन्स आउँछ।"),                                  # what comes is the subject
    (("Ambulance", "Here", "Come", "No"), {}, "एम्बुलेन्स यहाँ आउँदैन।"),
]
for items, options, expected in cases:
    check(" + ".join(i if isinstance(i, str) else str(i) for i in items) + (f" {options}" if options else ""),
          text(*items, **options), expected)

# Patterns the rules do not know keep the signed order
result = build(units("Go", "Eat"))
check("two verbs -> signed order", (result["text"], result["fallback"]), ("जानु खानु।", True))
result = build(units("Help", "Water"))
check("help + a thing -> signed order", (result["text"], result["fallback"]), ("मद्दत गर्नु पानी।", True))
result = build(units("I or Me", "Water"))
check("no verb -> signed order, nothing invented", (result["text"], result["fallback"]), ("म पानी।", True))

# Uncertain and noisy clips
result = build(units("I or Me", ("Fever", .45, "Cough", .3, "Headache", .1)))
check("uncertain sign stays in place", result["text"], "मलाई ज्वरो आएको छ।")
check("…is marked", [t["uncertain"] for t in result["tokens"]], [False, True])
check("…with its alternatives", [a["text"] for a in result["tokens"][1]["alternatives"]], ["खोकी", "टाउको दुखाइ"])
check("…and lowers the confidence", result["confidence"] < 0.45, True)
result = build(units("I or Me", ("Book", .10, "Read", .08), "Home", "Go"))
check("noise is dropped", (result["text"], result["dropped"]), ("म घर जान्छु।", 1))

# Letter folders named with the letter itself work the same as the codes
check("folder names म, आ, र", text("र", "आ", "म", "Come"), "राम आउनुहुन्छ।")
check("conjunct and vowel sign from Devanagari names", text("न", "म", "स", "+", "त", "ए"), "नमस्ते।")
check("क्ष / अं folder names", (text("क्ष", "म", "आ"), text("क", "आ", "अं")), ("क्षमा।", "कां।"))

# Fingerspelling the way people really do it: slow, with a letter sometimes read as a word or seen twice
check("slow spelling stays one word (मेरो)", text("MA", ("gap", 1.0), "E", ("gap", 1.0), "RA", ("gap", 1.0), "O"), "मेरो।")
check("a letter read as a word while spelling (र as राम्रो)",
      text("MA", ("gap", 1.0), "E", ("gap", 1.0), ("Good", .45, "RA", .35), "RA", ("gap", .8), "O"), "मेरो।")
check("a confident signed word next to letters stays a word", text("RA", "AA", "MA", ("Come", .93, "AA", .04)), "राम आउनुहुन्छ।")
check("possessive + place + verb", text("MA", ("gap", 1.0), "E", ("gap", 1.0), "RA", ("gap", 1.0), "O", ("gap", 1.0), "Home", "Go"), "म मेरो घर जान्छु।")
check("a pause still splits words when the word list says so", text("MA", ("gap", 1.2), "GHA", "RA", "Go"), "म घर जान्छु।")

# Word folders named in Nepali work the same as the English names
check("Nepali word folders", text("म (शब्द)", "घर", "जानु"), "म घर जान्छु।")
check("…same as English", text("म (शब्द)", "घर", "जानु"), text("I or Me", "Home", "Go"))
check("…symptom sentence", text("म (शब्द)", "ज्वरो"), "मलाई ज्वरो आएको छ।")
check("…मंगलबार / मङ्गलबार, बिहिबार", [canonical(x) for x in ("मंगलबार", "मङ्गलबार", "बिहिबार", "01_नमस्ते")],
      ["Tuesday", "Tuesday", "Thursday", "Namaste"])
check("…म alone stays the letter, ई ≠ इ", [canonical(x) for x in ("म", "ई", "इ")], ["MA", "II", "I"])
nepali_folders = [w["ne"] for k, w in WORDS.items() if k != "I or Me"] + ["म (शब्द)"]
check("all 52 Nepali word names are known", (check_labels(nepali_folders), len({canonical(x) for x in nepali_folders})), ([], 52))

# A spelling picked in the review replaces the letters
result = build([{"kind": "spelled", "text": "म", "conf": 0.8}] + units("Home", "Go"))
check("picked spelling acts like the word", result["text"], "म घर जान्छु।")

# The API schema accepts what the live room sends and what build() returns
request = SentenceBuildRequest(units=units("I or Me", "+", "Home", "Go"), options={"tense": "past"})
out = build([u.model_dump(exclude_none=True) for u in request.units], request.options.model_dump())
check("schema round trip", SentenceBuildOut(**out).text, "म घर गएँ।")

# ── Segmenter (dynamic window) ───────────────────────────────
config = {
    "recognition": {"min_frames": 10, "max_frames": 90, "preroll_frames": 5, "tail_frames": 5},
    "motion": {"velocity_threshold": 0.0032, "start_frames": 3, "start_window": 3, "smoothing": 0.5,
               "require_raised_hands": True, "use_hip_line": False, "rest_line": 0.90,
               "word_pause_seconds": 0.2, "sentence_pause_seconds": 1.5,
               "valley_speed": 0.004, "valley_frames": 2, "split_min_length": 40},
}


def frame(x, raised=True):
    f = np.zeros(291, np.float32)
    hand = np.zeros((21, 3), np.float32)
    hand[:, 0] = x + np.linspace(0, 0.05, 21)
    hand[:, 1] = 0.5 if raised else 0.97
    f[228:291] = hand.ravel()
    return f


def run(speeds, fps=30):
    """Feed frames whose hand moves by the given per-frame amount; returns clips and sentence ends."""
    seg, x, clips, ends = SignSegmenter(config), 0.3, [], []
    for i, v in enumerate(speeds):
        x += v
        now = i / fps
        clips += seg.update(frame(x), now)
        if seg.sentence_ended(now):
            ends.append(round(now, 2))
    return clips, ends


still, move, slow = [0.0] * 20, [0.012] * 25, [0.0015] * 4
clips, ends = run(still + move + still + move + still * 4)
check("two signs with a pause -> two clips", len(clips), 2)
check("clips are in signing order", clips[0]["t0"] < clips[1]["t0"], True)
check("one sentence end after the long pause", len(ends), 1)
clips, _ = run(still + move + slow + move + still * 3)
check("two signs with no pause -> split at the slow-down", len(clips), 2)
clips, ends = run(still * 5)
check("no signing -> no clip and no sentence end", (len(clips), ends), (0, []))

print()
if failures:
    print(f"{len(failures)} check(s) failed")
    sys.exit(1)
print("All checks passed.")
