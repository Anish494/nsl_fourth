"""Nepali verb endings for the sentence builder.

Agreement classes (who the verb agrees with):
    1sg म   1pl हामी   2 तिमी   hon तपाईं / आमा / डाक्टर (high honorific, the same for men and women)
    3sg ऊ   3f उनी (she, medium honorific)   3m उनी (he, medium honorific; also used for "they")

Tenses: present (simple present, also used for planned future events, as Nepali does),
past (simple past), future (the -ने छ future, for when the signer picks "future").

The root is the dictionary form without नु: पढ्नु -> पढ्, खानु -> खा, आउनु -> आउ.
Three regular root types are handled; जानु and आउनु change their stem in the past (गयो, आयो),
which the lexicon gives as past_stem.
"""

AGREEMENTS = ("1sg", "1pl", "2", "hon", "3sg", "3f", "3m")
TENSES = ("present", "past", "future")
ZWJ = "\u200d"     # र् + य is written with the eyelash ra: गर्‍यो, not गर्यो (which would show a reph)

# Endings after a root that ends in a consonant with a halant (पढ्).
_C_PRESENT = {"1sg": "छु", "1pl": "छौँ", "2": "छौ", "3sg": "छ", "3f": "छिन्", "3m": "छन्"}
_C_NEG_PRESENT = {"1sg": "दिनँ", "1pl": "दैनौँ", "2": "दैनौ", "3sg": "दैन", "3f": "दिनन्", "3m": "दैनन्"}
# Past endings for a consonant root are added to the root without its halant (पढ).
_C_PAST = {"1sg": "ेँ", "1pl": "्यौँ", "2": "्यौ", "3sg": "्यो", "3f": "िन्", "3m": "े"}
_C_NEG_PAST = {"1sg": "िनँ", "1pl": "ेनौँ", "2": "ेनौ", "3sg": "ेन", "3f": "िनन्", "3m": "ेनन्"}

# Past endings after a stem that ends in a vowel (खा, and the stems ग and आ of जानु and आउनु).
_V_PAST = {"1sg": "एँ", "1pl": "यौँ", "2": "यौ", "3sg": "यो", "3f": "इन्", "3m": "ए"}
_V_NEG_PAST = {"1sg": "इनँ", "1pl": "एनौँ", "2": "एनौ", "3sg": "एन", "3f": "इनन्", "3m": "एनन्"}

_FUTURE = {"1sg": "नेछु", "1pl": "नेछौँ", "2": "नेछौ", "3sg": "नेछ", "3f": "नेछिन्", "3m": "नेछन्"}

# हुनु as "to be": chha = location and state (छ), ho = identity (हो).
COPULA = {
    ("chha", "present", False): {"1sg": "छु", "1pl": "छौँ", "2": "छौ", "hon": "हुनुहुन्छ",
                                 "3sg": "छ", "3f": "छिन्", "3m": "छन्"},
    ("chha", "present", True): {"1sg": "छैनँ", "1pl": "छैनौँ", "2": "छैनौ", "hon": "हुनुहुन्न",
                                "3sg": "छैन", "3f": "छैनन्", "3m": "छैनन्"},
    ("ho", "present", False): {"1sg": "हुँ", "1pl": "हौँ", "2": "हौ", "hon": "हुनुहुन्छ",
                               "3sg": "हो", "3f": "हुन्", "3m": "हुन्"},
    ("ho", "present", True): {"1sg": "होइनँ", "1pl": "होइनौँ", "2": "होइनौ", "hon": "हुनुहुन्न",
                              "3sg": "होइन", "3f": "होइनन्", "3m": "होइनन्"},
    ("any", "past", False): {"1sg": "थिएँ", "1pl": "थियौँ", "2": "थियौ", "hon": "हुनुहुन्थ्यो",
                             "3sg": "थियो", "3f": "थिइन्", "3m": "थिए"},
    ("any", "past", True): {"1sg": "थिइनँ", "1pl": "थिएनौँ", "2": "थिएनौ", "hon": "हुनुहुन्नथ्यो",
                            "3sg": "थिएन", "3f": "थिइनन्", "3m": "थिएनन्"},
    ("any", "future", False): {"1sg": "हुनेछु", "1pl": "हुनेछौँ", "2": "हुनेछौ", "hon": "हुनुहुनेछ",
                               "3sg": "हुनेछ", "3f": "हुनेछिन्", "3m": "हुनेछन्"},
}


def _check(agr, tense):
    if agr not in AGREEMENTS:
        raise ValueError(f"unknown agreement {agr!r}")
    if tense not in TENSES:
        raise ValueError(f"unknown tense {tense!r}")


def _join(stem, ending):
    # र् followed by य needs the eyelash ra (ZWJ), otherwise fonts draw a reph on य
    if stem.endswith("र्") and ending.startswith("य"):
        return stem + ZWJ + ending
    return stem + ending


def _honorific(entry, tense, negative):
    infinitive = entry["root"] + "नु"            # पढ्नु, खानु, आउनु, गर्नु
    if tense == "past":
        return infinitive + ("भएन" if negative else "भयो")
    if tense == "future" and not negative:
        return infinitive + "हुनेछ"
    return infinitive + ("हुन्न" if negative else "हुन्छ")


def _plain(entry, agr, tense, negative):
    root, kind = entry["root"], entry["kind"]

    if tense == "future" and not negative:
        return root + _FUTURE[agr]

    if tense == "past":
        stem = entry.get("past_stem")
        if stem is not None or kind == "A":
            stem = stem if stem is not None else root
            return stem + (_V_NEG_PAST if negative else _V_PAST)[agr]
        if kind == "U":                           # आउ -> आ (given as past_stem); other उ roots drop उ
            return root[:-1] + (_V_NEG_PAST if negative else _V_PAST)[agr]
        base = root[:-1]                          # पढ् -> पढ
        ending = (_C_NEG_PAST if negative else _C_PAST)[agr]
        if ending.startswith("्"):                # पढ + ्यो -> पढ्यो, गर + ्यो -> गर्‍यो
            return _join(base + "्", ending[1:])
        return base + ending

    # present (and the negative future, which Nepali says with the negative present)
    if kind == "C":
        return root + (_C_NEG_PRESENT if negative else _C_PRESENT)[agr]
    if kind == "A":                               # खा -> खान्छु, खाँदिनँ
        if negative:
            return root + "ँ" + _C_NEG_PRESENT[agr]
        return root + "न्" + _C_PRESENT[agr]
    if kind == "U":                               # आउ -> आउँछु, आउँदिनँ
        return root + "ँ" + (_C_NEG_PRESENT if negative else _C_PRESENT)[agr]
    raise ValueError(f"unknown verb kind {kind!r}")


def verb_form(entry, agr, tense="present", negative=False, request=False):
    """Finite form of a verb entry from the lexicon, with its noun part (मद्दत गर्छु)."""
    _check(agr, tense)
    if request:
        # Polite request (to तपाईं): पढ्नुहोस्, negative नपढ्नुहोस्
        core = ("न" if negative else "") + entry["root"] + "नुहोस्"
    elif agr == "hon":
        core = _honorific(entry, tense, negative)
    else:
        core = _plain(entry, agr, tense, negative)
    prefix = entry.get("prefix")
    return f"{prefix} {core}" if prefix else core


def copula(agr, tense="present", negative=False, kind="chha"):
    """हुनु as 'to be': छु / हुँ / थिएँ / हुनेछु ..."""
    _check(agr, tense)
    if tense == "present":
        return COPULA[(kind, "present", negative)][agr]
    if tense == "future" and negative:            # "won't be" is said with the negative present
        return COPULA[("chha", "present", True)][agr]
    return COPULA[("any", tense, negative)][agr]


def symptom_predicate(entry, tense="present", negative=False):
    """'ज्वरो आएको छ' style predicate. The symptom is the grammatical subject (third person)."""
    if tense == "future" and not negative:
        return entry["future"]
    return f"{entry['perfect']} {copula('3sg', 'past' if tense == 'past' else 'present', negative)}"
