"""
Arrange the NSL23 dataset (Zenodo 10478554) into one folder per letter, then zip it.

    nsl_dataset/
        KA/   S1_Bright__KA.MOV, S1_Bright_Cropped__KA.MOV, S7_Prepared__KA.MOV, ...
        KHA/  ...
        A/    S1_Unprepared_Bright__A.MOV, ...
        ...
        labels.csv          folder, Devanagari letter, consonant/vowel, number of videos

Reads only the four downloaded zips (NSL_Consonant_Part_1/2/3.zip, NSL_Vowel.zip) straight from --src; any other
files and folders there are left alone. Nothing is extracted twice. Output goes to --src\\nsl_dataset unless --out is given.

Usage (Windows, from any folder):
    python arrange_nsl23.py --src "D:\\Ruby\\downloads"            # 1. dry run: report only, copies nothing
    python arrange_nsl23.py --src "D:\\Ruby\\downloads" --run      # 2. build nsl_dataset\\ and nsl_dataset.zip

Options:
    --out PATH            where to create nsl_dataset (default: same folder as --src)
    --no-cropped          leave out the "Cropped" copies (the dataset's augmented variants)
    --no-zip              build the folder but don't zip it
    --keep-continuous     copy the long "all letters in one video" recordings to nsl_unsplit\\ for later cutting

Only the Python standard library is used (Python 3.8+).
"""

import argparse
import csv
import re
import shutil
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path, PurePosixPath

VIDEO_EXT = {".mov", ".mp4", ".avi", ".mkv", ".m4v"}

# ---- Classes, using the nomenclature from Table 1 and Table 2 of the dataset description ----
CONSONANTS = [
    ("KA", "क"), ("KHA", "ख"), ("GA", "ग"), ("GHA", "घ"), ("NGA", "ङ"), ("CHA", "च"), ("CHHA", "छ"),
    ("JA", "ज"), ("JHA", "झ"), ("YAN", "ञ"), ("TA", "ट"), ("THA", "ठ"), ("DA", "ड"), ("DHA", "ढ"),
    ("NA", "ण"), ("TAA", "त"), ("THAA", "थ"), ("DAA", "द"), ("DHAA", "ध"), ("NAA", "न"), ("PA", "प"),
    ("PHA", "फ"), ("BA", "ब"), ("BHA", "भ"), ("MA", "म"), ("YA", "य"), ("RA", "र"), ("LA", "ल"),
    ("WA", "व"), ("T_SHA", "श"), ("M_SHA", "ष"), ("D_SHA", "स"), ("HA", "ह"), ("KSHA", "क्ष"),
    ("TRA", "त्र"), ("GYA", "ज्ञ"),
]
VOWELS = [
    ("A", "अ"), ("AA", "आ"), ("I", "इ"), ("II", "ई"), ("U", "उ"), ("UU", "ऊ"), ("RI", "ऋ"),
    ("E", "ए"), ("AI", "ऐ"), ("O", "ओ"), ("AU", "औ"), ("AM", "अं"), ("AH", "अः"),
]
CONSONANT_NAMES = {c for c, _ in CONSONANTS}
VOWEL_NAMES = {v for v, _ in VOWELS}

# ---- Spelling variants seen in the file list (Details Dataset.docx, Table 3) ----
COMMON_ALIASES = {
    "RE": "RI",          # S1, S2 vowels: RE = ऋ
    "D_SA": "D_SHA",     # S1, S2: D_SA (2).mov / D_SA.mov are copies of D_SHA (same durations)
    "K_SHA": "KSHA",     # S2: K_SHA.mov is a copy of KSHA.MOV (same duration)
    "ANGA": "NGA",       # S12 uses ANGA for ङ
}

# S7, S8, S10, S11 and S12 used a different romanisation for consonants. In it the plain "TA, THA, DA, DHA, NA" are
# most likely the DENTAL letters (त थ द ध न), and "T, THH, D, DHHA, N" the RETROFLEX ones (ट ठ ड ढ ण), which is the
# opposite of Table 1. CHECK THIS before training: open one video of each and compare with the alphabet chart.
# If any guess is wrong, edit the right-hand side here and run again.
SCHEME2_VOLUNTEERS = {"S7", "S8", "S10", "S11", "S12"}
SCHEME2_ALIASES = {
    "T": "TA",        # ट
    "TA": "TAA",      # त
    "THH": "THA",     # ठ
    "THHA": "THA",    # ठ (S10 spells it THHA)
    "THA": "THAA",    # थ
    "D": "DA",        # ड
    "DA": "DAA",      # द
    "DHHA": "DHA",    # ढ
    "DHA": "DHAA",    # ध
    "N": "NA",        # ण
    "NA": "NAA",      # न
    "NYA": "YAN",     # ञ
    "FA": "PHA",      # फ
    "KSH": "KSHA",    # क्ष
    "SHA": "T_SHA",   # श  (talabya)
    "SHHA": "M_SHA",  # ष  (murdhanya)
    "SA": "D_SHA",    # स  (dantya)
}
# Names that only appear in that scheme; finding one under another volunteer is reported as a warning
SCHEME2_ONLY = {"T", "THH", "THHA", "D", "DHHA", "N", "NYA", "FA", "KSH", "SHA", "SHHA", "SA"}

# Long recordings that contain every letter ("all", or a whole set in one shot)
CONTINUOUS = re.compile(r"(^|_)ALL(_|$)|CONSONANT|VOWEL|CAMERA|REAL_?WORLD|UNPREPARED|PREPARED", re.I)


VOLUNTEER_PREFIX = re.compile(r"^S\d{1,2}[_\s\-]+", re.I)


def clean_stem(stem):
    """'S1_KA' -> 'KA', 'KA (2)' -> 'KA', 's1_d_sha' -> 'D_SHA'. Files are named like S1_BA, S1_T_SHA."""
    s = VOLUNTEER_PREFIX.sub("", stem.strip())
    s = re.sub(r"\s*\(\d+\)\s*$", "", s)
    return re.sub(r"[\s\-]+", "_", s).upper()


def describe(parts):
    """From the path inside the zip, find the volunteer, the kind (consonant/vowel) and the recording condition.
    Folder names look like S1_NSL_Consonant_Bright_Cropped or S3_NSL_Vowel_Unprepared_RealWorld."""
    volunteer, condition, kind = None, "", None
    for i, p in enumerate(parts):
        m = re.match(r"^(S\d{1,2})(?:_|$)", p, re.I)
        if not m and volunteer:
            # nested layout such as S1/Bright/KA.MOV: deeper folder names become part of the condition
            if re.match(r"^(nsl_)?(consonants?|vowels?)$", p, re.I):
                kind = "vowel" if "vowel" in p.lower() else "consonant"
            else:
                condition = f"{condition}_{p}".strip("_")
            continue
        if m:
            volunteer = m.group(1).upper()
            rest = p[m.end():]
            rest = re.sub(r"^NSL_?", "", rest, flags=re.I)
            km = re.match(r"^(consonants?|vowels?)_?", rest, re.I)
            if km:
                kind = "vowel" if km.group(1).lower().startswith("vowel") else "consonant"
                rest = rest[km.end():]
            condition = rest.strip("_") or condition
    if kind is None:
        joined = "/".join(parts).lower()
        kind = "vowel" if "vowel" in joined else "consonant" if "consonant" in joined else None
    return volunteer, condition, kind


def classify(path_parts, filename):
    """Returns (status, class_name, info) where status is 'ok', 'continuous' or 'unknown'."""
    stem, ext = filename.rsplit(".", 1) if "." in filename else (filename, "")
    volunteer, condition, kind = describe(path_parts)
    name = clean_stem(stem)
    info = {"volunteer": volunteer or "S?", "condition": condition, "kind": kind, "raw": name,
            "cropped": "crop" in condition.lower() or "crop" in "/".join(path_parts).lower(), "note": ""}

    if CONTINUOUS.search(name):
        return "continuous", None, info

    label = COMMON_ALIASES.get(name, name)
    if volunteer in SCHEME2_VOLUNTEERS and kind != "vowel":
        label = SCHEME2_ALIASES.get(name, COMMON_ALIASES.get(name, name))
        if name in SCHEME2_ALIASES:
            info["note"] = f"{name} -> {label} (S7-style naming, please verify)"
    elif name in SCHEME2_ONLY:
        info["note"] = f"{name} looks like S7-style naming under {volunteer}"

    valid = VOWEL_NAMES if kind == "vowel" else CONSONANT_NAMES if kind == "consonant" else VOWEL_NAMES | CONSONANT_NAMES
    if label in valid:
        return "ok", label, info
    return "unknown", None, info


def target_name(info, filename):
    """S1 + Bright + 'S1_KA.mp4' -> 'S1_Bright__KA.mp4' (the volunteer isn't repeated)"""
    cond = info["condition"] or "NA"
    return f"{info['volunteer']}_{cond}__{VOLUNTEER_PREFIX.sub('', filename)}"


# Only the four NSL23 downloads are read. Every other file and folder in --src is ignored.
# A browser may add " (1)" when a file is downloaded twice; that copy is used only if the original is missing.
NSL_ZIP = re.compile(r"^NSL_(Consonant_Part_\d+|Vowel)(\s*\(\d+\))?\.zip$", re.I)
EXPECTED = ["NSL_Consonant_Part_1.zip", "NSL_Consonant_Part_2.zip", "NSL_Consonant_Part_3.zip", "NSL_Vowel.zip"]


def find_zips(src):
    chosen = {}
    for p in sorted(Path(src).iterdir()):
        m = NSL_ZIP.match(p.name) if p.is_file() else None
        if not m:
            continue
        key = f"NSL_{m.group(1)}".lower()
        if key not in chosen or (m.group(2) is None):   # prefer the name without " (1)"
            chosen[key] = p
    zips = sorted(chosen.values(), key=lambda p: p.name.lower())
    if not zips:
        sys.exit(f"None of the NSL23 zips were found in {src}. Expected: {', '.join(EXPECTED)}")
    print("Reading:")
    for z in zips:
        print(f"   {z.name}  ({z.stat().st_size / 1e9:.2f} GB)")
    found = {k.lower() for k in chosen}
    missing = [e for e in EXPECTED if e[:-4].lower() not in found]
    if missing:
        print(f"   Missing (letters from these won't be included): {', '.join(missing)}")
    return zips


def iter_sources(src, skipped):
    """Yields (zip_path, member) for every video inside the NSL23 zips that sits in a volunteer folder."""
    for z in find_zips(src):
        try:
            zf = zipfile.ZipFile(z)
        except zipfile.BadZipFile:
            sys.exit(f"{z.name} is not a complete zip file. Download it again (an interrupted download looks like this).")
        with zf:
            for m in zf.infolist():
                if m.is_dir() or "__MACOSX" in m.filename:
                    continue
                parts = PurePosixPath(m.filename).parts
                in_volunteer_folder = any(re.match(r"^S\d{1,2}_", p, re.I) for p in parts[:-1])
                if PurePosixPath(m.filename).suffix.lower() in VIDEO_EXT and in_volunteer_folder:
                    yield z, m
                else:
                    skipped.append(f"{z.name} :: {m.filename}")


def main():
    ap = argparse.ArgumentParser(description="Arrange NSL23 into one folder per consonant/vowel.")
    ap.add_argument("--src", required=True, help="folder containing NSL_Consonant_Part_*.zip and NSL_Vowel.zip")
    ap.add_argument("--out", help="folder in which nsl_dataset is created (default: --src)")
    ap.add_argument("--run", action="store_true", help="actually copy files (without it: dry run)")
    ap.add_argument("--no-cropped", action="store_true", help="skip the Cropped (augmented) copies")
    ap.add_argument("--no-zip", action="store_true", help="don't create nsl_dataset.zip")
    ap.add_argument("--keep-continuous", action="store_true", help="copy all-letters-in-one recordings to nsl_unsplit")
    args = ap.parse_args()

    out_root = Path(args.out or args.src)
    dataset = out_root / "nsl_dataset"
    unsplit = out_root / "nsl_unsplit"

    plan, continuous, unknown, notes, skipped_cropped, other = [], [], [], Counter(), 0, []
    for zpath, member in iter_sources(args.src, other):
        parts = PurePosixPath(member.filename).parts
        filename = parts[-1]
        status, label, info = classify(parts[:-1], filename)
        if info["note"]:
            notes[info["note"]] += 1
        if status == "continuous":
            continuous.append((zpath, member, info))
        elif status == "unknown":
            unknown.append(f"{zpath.name} :: {member.filename}")
        elif args.no_cropped and info["cropped"]:
            skipped_cropped += 1
        else:
            plan.append((zpath, member, label, info))

    # Make sure no two videos end up with the same name in one folder
    seen = defaultdict(int)
    final = []
    for zpath, member, label, info in plan:
        name = target_name(info, PurePosixPath(member.filename).name)
        key = (label, name.lower())
        seen[key] += 1
        if seen[key] > 1:
            stem, dot, ext = name.rpartition(".")
            name = f"{stem}__dup{seen[key]}.{ext}"
        final.append((zpath, member, label, info, name))

    # ---- Report ----
    per_class = Counter(label for _, _, label, _, _ in final)
    per_vol = defaultdict(Counter)
    for _, _, label, info, _ in final:
        per_vol[label][info["volunteer"]] += 1
    print(f"\nVideos sorted into letter folders: {len(final)}"
          + (f"   (Cropped copies skipped: {skipped_cropped})" if args.no_cropped else ""))
    print(f"{'class':<7}{'letter':<7}{'videos':>7}   per volunteer")
    for names in (CONSONANTS, VOWELS):
        for cls, letter in names:
            vols = ", ".join(f"{v}:{n}" for v, n in sorted(per_vol[cls].items(), key=lambda x: int(x[0][1:]) if x[0][1:].isdigit() else 99))
            flag = "   <-- no videos" if per_class[cls] == 0 else ""
            print(f"{cls:<7}{letter:<7}{per_class[cls]:>7}   {vols}{flag}")
    if notes:
        print("\nRenamed using the S7-style naming (check these against the alphabet chart):")
        for n, c in sorted(notes.items()):
            print(f"   {n}   x{c}")
    print(f"\nAll-letters-in-one recordings (not placed in letter folders): {len(continuous)}")
    for zpath, member, info in continuous:
        print(f"   {info['volunteer']:<4} {member.filename}")
    if other:
        print(f"\nOther files inside the zips, ignored ({len(other)}):")
        for o in other[:15]:
            print("   " + o)
        if len(other) > 15:
            print(f"   ... and {len(other) - 15} more")
    if unknown:
        print(f"\nNOT RECOGNISED ({len(unknown)}). Add them to COMMON_ALIASES and run again:")
        for u in unknown:
            print("   " + u)

    if not args.run:
        print("\nDry run only. Nothing was copied. Add --run to build nsl_dataset.")
        return

    # ---- Copy (streamed straight from the zips) ----
    need = sum(m.file_size for _, m, _, _, _ in final) + (sum(m.file_size for _, m, _ in continuous) if args.keep_continuous else 0)
    free = shutil.disk_usage(out_root).free
    extra = 0 if args.no_zip else need
    if free < need + extra:
        sys.exit(f"Not enough disk space: need about {(need + extra) / 1e9:.1f} GB, free {free / 1e9:.1f} GB. "
                 f"Use --out to pick another drive, or --no-zip.")
    dataset.mkdir(parents=True, exist_ok=True)
    for cls, _ in CONSONANTS + VOWELS:
        (dataset / cls).mkdir(exist_ok=True)

    open_zips = {}
    def zf_for(p):
        if p not in open_zips:
            open_zips[p] = zipfile.ZipFile(p)
        return open_zips[p]

    done = 0
    for zpath, member, label, info, name in final:
        dest = dataset / label / name
        if not (dest.exists() and dest.stat().st_size == member.file_size):   # resumable: skips finished files
            with zf_for(zpath).open(member) as fsrc, open(dest, "wb") as fdst:
                shutil.copyfileobj(fsrc, fdst, 8 * 1024 * 1024)
        done += 1
        if done % 25 == 0 or done == len(final):
            print(f"\r  copied {done}/{len(final)}", end="", flush=True)
    print()

    if args.keep_continuous and continuous:
        for zpath, member, info in continuous:
            d = unsplit / info["volunteer"]
            d.mkdir(parents=True, exist_ok=True)
            dest = d / f"{info['condition'] or 'NA'}__{PurePosixPath(member.filename).name}"
            if not (dest.exists() and dest.stat().st_size == member.file_size):
                with zf_for(zpath).open(member) as fsrc, open(dest, "wb") as fdst:
                    shutil.copyfileobj(fsrc, fdst, 8 * 1024 * 1024)
        print(f"  {len(continuous)} all-letters recordings copied to {unsplit}")
    for z in open_zips.values():
        z.close()

    with open(dataset / "labels.csv", "w", newline="", encoding="utf-8-sig") as f:   # utf-8-sig: Excel shows Devanagari
        w = csv.writer(f)
        w.writerow(["folder", "letter", "type", "videos"])
        for cls, letter in CONSONANTS:
            w.writerow([cls, letter, "consonant", per_class[cls]])
        for cls, letter in VOWELS:
            w.writerow([cls, letter, "vowel", per_class[cls]])
    print(f"Folder ready: {dataset}")

    if not args.no_zip:
        zip_path = out_root / "nsl_dataset.zip"
        files = sorted(p for p in dataset.rglob("*") if p.is_file())
        # Videos are already compressed, so they're stored as-is (fast, same size); ZIP64 allows > 4 GB
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as zf:
            for i, p in enumerate(files, 1):
                zf.write(p, p.relative_to(out_root).as_posix())
                if i % 25 == 0 or i == len(files):
                    print(f"\r  zipped {i}/{len(files)}", end="", flush=True)
        print(f"\nZip ready: {zip_path}  ({zip_path.stat().st_size / 1e9:.2f} GB)")


if __name__ == "__main__":
    main()
