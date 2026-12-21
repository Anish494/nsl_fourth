"""Check that every gesture folder name is understood by the sentence builder, before you train.

    python scripts/check_class_names.py "D:/nsl dataset"           folder with one sub-folder per gesture
    python scripts/check_class_names.py sign_model/class_mapping.json

Prints what each folder becomes (word or letter) and stops with an error if a name is unknown, if two folders
mean the same class, or if the counts are not 52 words + 36 consonants + 12 vowels.
Fix unknown names by renaming the folder, or add them to sign_model/label_aliases.json.
"""

import json
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.sentence.lexicon import CONSONANTS, VOWELS, WORDS, canonical, display, kind_of  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")         # Windows terminals: show Nepali instead of crashing


def names_from(path):
    path = Path(path)
    if path.suffix.lower() == ".json":
        return list(json.loads(path.read_text(encoding="utf-8-sig")))
    folders = [p for p in path.iterdir() if p.is_dir()]
    if {p.name.lower() for p in folders} & {"train", "val", "valid", "test"}:      # split layout: look inside
        folders = [q for p in folders for q in p.iterdir() if q.is_dir()]
    return sorted({unicodedata.normalize("NFC", p.name) for p in folders})


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    names = names_from(sys.argv[1])
    by_class, unknown = defaultdict(list), []
    for name in names:
        code = canonical(name)
        kind = kind_of(code)
        if kind == "unknown":
            unknown.append(name)
        else:
            by_class[code].append(name)
        print(f"  {name:<22} -> {kind:<7} {code if code != name else '':<14} shows as {display(code)}")

    errors = []
    if unknown:
        errors.append("not recognised: " + ", ".join(unknown) + "   (rename, or add to sign_model/label_aliases.json)")
    for code, folders in by_class.items():
        if len(folders) > 1:
            errors.append(f"{' and '.join(folders)} are the same class ({code}); merge or rename one")
    words = sum(1 for c in by_class if c in WORDS)
    consonants = sum(1 for c in by_class if c in CONSONANTS)
    vowels = sum(1 for c in by_class if c in VOWELS)
    print(f"\n{len(names)} folders: {words} words, {consonants} consonants, {vowels} vowels")
    if (words, consonants, vowels) != (52, 36, 12):
        missing = [c for c in WORDS if c not in by_class] + [c for c in CONSONANTS if c not in by_class] + \
                  [c for c in VOWELS if c not in by_class and c != "RI"]
        if missing:
            print("missing: " + ", ".join(display(c) if c in WORDS else f"{display(c)} ({c})" for c in missing))
        if "MA" in by_class and "I or Me" not in by_class:
            print('note: a folder named "म" is the letter म. Name the word sign "म (शब्द)".')
        errors.append("expected 52 words, 36 consonants, 12 vowels")
    if errors:
        print("\nproblems:\n  " + "\n  ".join(errors))
        sys.exit(1)
    print("all good")


if __name__ == "__main__":
    main()
