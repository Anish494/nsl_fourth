"""Everything the sentence builder knows about the model's 100 classes.

    52 word signs    English class names, as in class_mapping.json ("I or Me", "Read", ...)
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

import unicodedata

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
# Both work: every label is turned into the code first.
LETTER_ALIASES = {**{ne: code for code, ne in CONSONANTS.items()},
                  **{ne: code for code, (ne, _sign) in VOWELS.items()}}


def canonical(label):
    """Class name as the builder knows it: a Devanagari letter folder name becomes its code (म -> MA)."""
    if not isinstance(label, str):
        return label
    clean = unicodedata.normalize("NFC", label.strip())
    return LETTER_ALIASES.get(clean, clean)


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
