"""Everything the sentence builder knows about the model's 100 classes.

    52 word signs    English class names ("I or Me", "Read", ...) or Nepali folder names (नमस्ते, पढ्नु, ...)
    36 consonants    NSL23 folder names produced by arrange_nsl23.py (KA, KHA, ..., GYA)
    12 vowels        A, AA, I, II, U, UU, E, AI, O, AU, AM, AH  (RI is also understood if you train it)

Word entries
    ne      Nepali form used in both modes (verbs in dictionary form, ending in नु)
    pos     part of speech: person, noun, place, time, question, verb, adjective, symptom,
            greeting, answer
    agr     agreement class of a person (who the verb agrees with):
              1sg म | 1pl हामी | 2 तिमी | hon तपाईं / elders / doctor | 3sg ऊ | 3f उनी (she) | 3m उनी (he)
    erg     form with the ergative ले (subject of a transitive verb in the past)
    dat     form with लाई (experiencer of a symptom, person who is helped)

Nothing here makes decisions. builder.py reads these tables.
"""

import json
import re
import unicodedata
from pathlib import Path

PERSON, NOUN, PLACE, TIME, QUESTION, VERB = "person", "noun", "place", "time", "question", "verb"
ADJECTIVE, SYMPTOM, GREETING, ANSWER = "adjective", "symptom", "greeting", "answer"


def person(ne, agr, erg, dat, pronoun=True):
    return {"ne": ne, "pos": PERSON, "agr": agr, "erg": erg, "dat": dat, "pronoun": pronoun}


def noun(ne, pos=NOUN, **extra):
    return {"ne": ne, "pos": pos, **extra}


def verb(ne, root, kind, transitive, **extra):
    # kind: "C" root ends in a consonant (पढ्), "A" root ends in आ (खा), "U" root ends in उ (आउ)
    return {"ne": ne, "pos": VERB, "root": root, "kind": kind, "transitive": transitive, **extra}


WORDS = {
    # people (8 pronoun / kinship signs + 2 professions)
    "I or Me":       person("म", "1sg", "मैले", "मलाई"),
    "We":            person("हामी", "1pl", "हामीले", "हामीलाई"),
    "You":           person("तपाईं", "hon", "तपाईंले", "तपाईंलाई"),
    "She":           person("उनी", "3f", "उनले", "उनलाई"),
    "Mother":        person("आमा", "hon", "आमाले", "आमालाई", pronoun=False),
    "Father":        person("बुबा", "hon", "बुबाले", "बुबालाई", pronoun=False),
    "Elder Brother": person("दाइ", "hon", "दाइले", "दाइलाई", pronoun=False),
    "Elder Sister":  person("दिदी", "hon", "दिदीले", "दिदीलाई", pronoun=False),
    "Doctor":        person("डाक्टर", "hon", "डाक्टरले", "डाक्टरलाई", pronoun=False),
    "Nurse":         person("नर्स", "hon", "नर्सले", "नर्सलाई", pronoun=False),

    # things
    "Book":      noun("किताब"),
    "Water":     noun("पानी"),
    "Medicine":  noun("औषधि"),
    "Injection": noun("सुई"),
    "Bandage":   noun("पट्टी"),
    "Ambulance": noun("एम्बुलेन्स"),
    "Time":      noun("समय"),

    # places: nouns take मा with a verb that is not a movement; adverbs never take a marker
    "Home":     noun("घर", PLACE, adverb=False),
    "Hospital": noun("अस्पताल", PLACE, adverb=False),
    "Here":     noun("यहाँ", PLACE, adverb=True),
    "Left":     noun("बायाँ", PLACE, adverb=True),
    "Right":    noun("दायाँ", PLACE, adverb=True),

    # time
    "Today":     noun("आज", TIME, tense=None),
    "Tomorrow":  noun("भोलि", TIME, tense=None),       # Nepali uses the present for planned events
    "Yesterday": noun("हिजो", TIME, tense="past"),
    "Monday":    noun("सोमबार", TIME, tense=None),
    "Tuesday":   noun("मङ्गलबार", TIME, tense=None),
    "Wednesday": noun("बुधबार", TIME, tense=None),
    "Thursday":  noun("बिहीबार", TIME, tense=None),
    "Friday":    noun("शुक्रबार", TIME, tense=None),
    "Saturday":  noun("शनिबार", TIME, tense=None),
    "Sunday":    noun("आइतबार", TIME, tense=None),

    # question words. copula: which "to be" a question without a verb takes
    #   chha = location / state (कहाँ छ?)   ho = identity (को हो?)
    "What":  noun("के", QUESTION, copula="ho"),
    "When":  noun("कहिले", QUESTION, copula=None),
    "Where": noun("कहाँ", QUESTION, copula="chha"),
    "Who":   noun("को", QUESTION, copula="ho", erg="कसले"),

    # verbs
    "Come": verb("आउनु", "आउ", "U", False, motion=True, past_stem="आ"),
    "Go":   verb("जानु", "जा", "A", False, motion=True, past_stem="ग"),
    "Eat":  verb("खानु", "खा", "A", True),
    "Read": verb("पढ्नु", "पढ्", "C", True),
    "Play": verb("खेल्नु", "खेल्", "C", "object"),     # transitive only when something is played
    "Help": verb("मद्दत गर्नु", "गर्", "C", True, prefix="मद्दत", help=True),

    # states
    "Good":   noun("राम्रो", ADJECTIVE),
    "Bad":    noun("नराम्रो", ADJECTIVE),
    "Strong": noun("बलियो", ADJECTIVE),
    "Sick":   noun("बिरामी", ADJECTIVE),

    # symptoms: said with the person in the dative ("मलाई ज्वरो आएको छ")
    "Fever":    noun("ज्वरो", SYMPTOM, perfect="ज्वरो आएको", future="ज्वरो आउनेछ"),
    "Cough":    noun("खोकी", SYMPTOM, perfect="खोकी लागेको", future="खोकी लाग्नेछ"),
    "Headache": noun("टाउको दुखाइ", SYMPTOM, perfect="टाउको दुखेको", future="टाउको दुख्नेछ"),

    # social
    "Namaste": noun("नमस्ते", GREETING),
    "Yes":     noun("हो", ANSWER),
    "No":      noun("होइन", ANSWER),
}

# Words that can only arrive by fingerspelling but have a grammatical role.
# A fingerspelled word equal to one of these is treated like the sign.
SPELLED_WORDS = {
    "तिमी": person("तिमी", "2", "तिमीले", "तिमीलाई"),
    "ऊ":    person("ऊ", "3sg", "उसले", "उसलाई"),
    "उनी":  person("उनी", "3m", "उनले", "उनलाई"),
    "उहाँ": person("उहाँ", "hon", "उहाँले", "उहाँलाई"),
    # possessives: they belong to the next thing or place (मेरो घर); "possessive" = the owner's agreement
    "मेरो":    {"ne": "मेरो", "pos": NOUN, "possessive": "1sg"},
    "हाम्रो":   {"ne": "हाम्रो", "pos": NOUN, "possessive": "1pl"},
    "तिम्रो":   {"ne": "तिम्रो", "pos": NOUN, "possessive": "2"},
    "तपाईंको": {"ne": "तपाईंको", "pos": NOUN, "possessive": "hon"},
    "उसको":    {"ne": "उसको", "pos": NOUN, "possessive": "3sg"},
    "उनको":    {"ne": "उनको", "pos": NOUN, "possessive": "3m"},
}

CONSONANTS = {
    "KA": "क", "KHA": "ख", "GA": "ग", "GHA": "घ", "NGA": "ङ",
    "CHA": "च", "CHHA": "छ", "JA": "ज", "JHA": "झ", "YAN": "ञ",
    "TA": "ट", "THA": "ठ", "DA": "ड", "DHA": "ढ", "NA": "ण",
    "TAA": "त", "THAA": "थ", "DAA": "द", "DHAA": "ध", "NAA": "न",
    "PA": "प", "PHA": "फ", "BA": "ब", "BHA": "भ", "MA": "म",
    "YA": "य", "RA": "र", "LA": "ल", "WA": "व",
    "T_SHA": "श", "M_SHA": "ष", "D_SHA": "स", "HA": "ह",
    "KSHA": "क्ष", "TRA": "त्र", "GYA": "ज्ञ",
}

# (independent letter, sign written after a consonant). अ adds nothing to a consonant.
VOWELS = {
    "A": ("अ", ""), "AA": ("आ", "ा"), "I": ("इ", "ि"), "II": ("ई", "ी"),
    "U": ("उ", "ु"), "UU": ("ऊ", "ू"), "RI": ("ऋ", "ृ"), "E": ("ए", "े"),
    "AI": ("ऐ", "ै"), "O": ("ओ", "ो"), "AU": ("औ", "ौ"),
    "AM": ("अं", "ं"), "AH": ("अः", "ः"),
}
MODIFIERS = {"AM", "AH"}      # anusvara and visarga attach to the syllable before them
HALANT = "्"

WORD, LETTER, UNKNOWN = "word", "letter", "unknown"

# Letter folders may be named with the letter itself ("म", "आ", "क्ष") instead of the code ("MA", "AA", "KSHA").
# Letters must match exactly: इ / ई and उ / ऊ are different classes.
LETTER_ALIASES = {**{ne: code for code, ne in CONSONANTS.items()},
                  **{ne: code for code, (ne, _sign) in VOWELS.items()}}

# Word folders may be named in Nepali. The Nepali form in WORDS always works; these are other common spellings.
# "म" alone is the letter MA, so name the I/Me word folder "म (शब्द)" (or "I or Me").
# Anything else: add it to sign_model/label_aliases.json, e.g. {"मेरो": "I or Me"}.
WORD_SPELLINGS = {
    "I or Me": ["म (शब्द)", "म शब्द", "म-शब्द", "I", "Me"],
    "You": ["तपाई", "तपाइँ", "तपाईँ"],
    "Mother": ["मुमा", "ममी"],
    "Father": ["बुवा", "बाबा", "बा"],
    "Elder Brother": ["दाई", "दाजु"],
    "Doctor": ["डक्टर"],
    "Book": ["पुस्तक"],
    "Injection": ["इन्जेक्सन", "इन्जेक्शन"],
    "Bandage": ["ब्यान्डेज"],
    "Ambulance": ["एम्बुलेंस"],
    "Here": ["यहा", "यता"],
    "Left": ["बाया", "देब्रे"],
    "Right": ["दाया", "दाहिने"],
    "Where": ["कहा"],
    "Come": ["आउ", "आउन"],
    "Go": ["जा", "जाउ", "जान"],
    "Eat": ["खा", "खाना", "खान"],
    "Read": ["पढ", "पढ्न", "पढाइ"],
    "Play": ["खेल", "खेल्न"],
    "Help": ["मद्दत", "सहयोग", "मदत", "सहयोग गर्नु"],
    "Headache": ["टाउको दुख्नु", "टाउको दुखेको", "टाउको दुख्यो"],
    "Namaste": ["नमस्कार"],
    "Yes": ["हजुर"],
    "No": ["हैन", "छैन"],
}


def _loose(text):
    """Spelling-tolerant key for word names: ी=ि, ू=ु, ँ=ं, ङ्=ं, व=ब, श/ष=स, no spaces or punctuation,
    no number prefix ("01_नमस्ते"), English in lower case."""
    t = unicodedata.normalize("NFC", str(text)).strip().lower()
    t = re.sub(r"^[0-9०-९]+\s*[._\-)]*\s*", "", t)
    for a, b in (("\u200d", ""), ("\u200c", ""), ("ी", "ि"), ("ू", "ु"), ("ँ", "ं"), ("ङ्", "ं"),
                 ("व", "ब"), ("श", "स"), ("ष", "स"), ("ई", "इ"), ("ऊ", "उ")):
        t = t.replace(a, b)
    return re.sub(r"[\s_\-().,।]+", "", t)


def _word_keys():
    keys = {}
    for code, entry in WORDS.items():
        names = [code, *WORD_SPELLINGS.get(code, [])]
        if entry["ne"] not in LETTER_ALIASES:          # "म" stays the letter
            names.append(entry["ne"])
        for name in names:
            key = _loose(name)
            if keys.get(key, code) != code:
                raise ValueError(f"word spelling {name!r} is used for both {keys[key]} and {code}")
            keys[key] = code
    return keys


WORD_KEYS = _word_keys()
EXTRA_ALIASES = {}          # {"folder name": "class"} from sign_model/label_aliases.json, see load_aliases()
ALIAS_FILE = Path(__file__).resolve().parents[2] / "sign_model" / "label_aliases.json"


def load_aliases(path):
    """Read the optional alias file. Keys starting with "_" are comments."""
    path = Path(path)
    EXTRA_ALIASES.clear()
    if path.exists():
        for name, target in json.loads(path.read_text(encoding="utf-8-sig")).items():
            if not str(name).startswith("_"):
                EXTRA_ALIASES[unicodedata.normalize("NFC", str(name).strip())] = str(target).strip()
    return dict(EXTRA_ALIASES)


def canonical(label):
    """Class name as the builder knows it: a letter becomes its code (म -> MA, क्ष -> KSHA) and a Nepali word
    folder becomes the word's code (नमस्ते -> Namaste, मंगलबार -> Tuesday). Unknown names come back unchanged."""
    if not isinstance(label, str):
        return label
    clean = unicodedata.normalize("NFC", label.strip())
    clean = unicodedata.normalize("NFC", EXTRA_ALIASES.get(clean, clean))
    if clean in WORDS or clean in CONSONANTS or clean in VOWELS:
        return clean
    if clean in LETTER_ALIASES:
        return LETTER_ALIASES[clean]
    return WORD_KEYS.get(_loose(clean), clean)


def kind_of(label):
    label = canonical(label)
    if label in WORDS:
        return WORD
    if label in CONSONANTS or label in VOWELS:
        return LETTER
    return UNKNOWN


def display(label):
    """What to show for a class: the Nepali word, or the letter itself."""
    label = canonical(label)
    if label in WORDS:
        return WORDS[label]["ne"]
    if label in CONSONANTS:
        return CONSONANTS[label]
    if label in VOWELS:
        return VOWELS[label][0]
    return label


def entry_for_spelled(text):
    """Lexicon entry for a fingerspelled word that matches a sign or a spelled-only word, else None."""
    if text in SPELLED_WORDS:
        return SPELLED_WORDS[text]
    for label, entry in WORDS.items():
        if entry["ne"] == text and entry["pos"] != VERB:
            return {**entry, "label": label}
    return None


def check_labels(labels):
    """Class names the sentence builder does not know (they would be shown as-is)."""
    return sorted(label for label in labels if kind_of(label) == UNKNOWN)


try:
    load_aliases(ALIAS_FILE)
except (OSError, ValueError) as error:          # a broken alias file must not stop the server
    print(f"sentence builder: could not read {ALIAS_FILE.name}: {error}")
