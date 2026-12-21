"""Shared settings and helpers for balancing and augmenting D:\\Ruby\\nsl_fourth\\Dataset.

Layout:  Dataset\\train\\<class>\\*.npy   Dataset\\val\\...   Dataset\\test\\...
         Dataset\\split_manifest.csv  (written by build_final_dataset.py; optional)

A file is an AUGMENTED sample if its name starts with "aug_", or if split_manifest.csv says it was copied
from a file whose name starts with "aug_" (the old word augmentations were renamed to 00000.npy... when the
final dataset was built, and the manifest still knows their original names).
An augmented file and the original it was made from form one FAMILY. A family always stays together in train:
otherwise a test clip would have near-copies in train, and the test score would be too good to be true.
"""

import csv
import os
import re
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path, PureWindowsPath

PROJECT_ROOT = Path(__file__).resolve().parents[2]                  # D:\Ruby\nsl_fourth
DATASET_ROOT = Path(os.getenv("NSL_DATASET") or PROJECT_ROOT / "Dataset")
SPLITS = ("train", "val", "test")

# Same numbers as the old project: per class 182 train, 39 val, 39 test = 70 : 15 : 15 of 260.
# A class with fewer than 260 original clips gives val and test 15 % of its originals each instead of 39,
# so a small class is not emptied into val/test (train would then be built almost only from copies).
EVAL_TARGET = 39            # val and test, per class, originals only (upper limit)
EVAL_SHARE = 0.15
TRAIN_TARGET = 182          # train, per class, originals + augmented
RANDOM_SEED = 42

AUG_NAME = re.compile(r"^aug_(?P<parent>.+)_(?P<n>\d{5})$")
AUGMENTED_FROM, OPS_SEP = "augmented from ", " | "

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")                          # Nepali class names in the terminal


@dataclass
class Sample:
    split: str
    cls: str
    path: Path
    original_name: str      # file name before the final dataset was built (from the manifest), else the name
    source: str             # source dataset (from the manifest), else "local"
    is_aug: bool
    family: tuple           # (class, source, original stem): same for an original and its augmented copies
    ours: bool = False      # a copy made by these scripts (it can follow its clip); False for the old word copies


class Manifest:
    """split_manifest.csv, if there is one. Kept up to date when files move."""

    def __init__(self, root):
        self.path = Path(root) / "split_manifest.csv"
        self.rows, self.by_file = [], {}
        self.fields = ["split", "class", "file", "source", "original"]      # used if there is no manifest yet
        if self.path.exists():
            with open(self.path, newline="", encoding="utf-8-sig") as f:
                reader = csv.DictReader(f)
                self.fields, self.rows = list(reader.fieldnames), list(reader)
            self.by_file = {r["file"].replace("\\", "/"): r for r in self.rows}

    def lookup(self, rel):
        return self.by_file.get(rel)

    def moved(self, old_rel, new_rel, split):
        row = self.by_file.pop(old_rel, None)
        if row is not None:
            row["file"], row["split"] = new_rel, split
            self.by_file[new_rel] = row

    def added(self, rel, split, cls, parent_rel, ops):
        """A new augmented copy. Its parent is stored by the parent's ORIGINAL path, which never changes,
        so the copy can always be traced to its clip even after files are moved and renamed."""
        parent = self.by_file.get(parent_rel, {})
        row = {k: "" for k in self.fields}
        row.update(split=split, **{"class": cls}, file=rel, source=parent.get("source", "local"),
                   original=f"{AUGMENTED_FROM}{parent.get('original') or parent_rel}{OPS_SEP}{ops}")
        self.rows.append(row)
        self.by_file[rel] = row

    def removed(self, rel):
        row = self.by_file.pop(rel, None)
        if row is not None:
            self.rows.remove(row)

    def save(self):
        if self.path.exists():
            shutil.copyfile(self.path, self.path.with_suffix(".csv.bak"))
        with open(self.path, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.DictWriter(f, fieldnames=self.fields)
            writer.writeheader()
            writer.writerows(sorted(self.rows, key=lambda r: (r["split"], r["class"], r["file"])))


def rel(root, path):
    return Path(path).relative_to(root).as_posix()


def scan(root, manifest):
    """Every .npy in train/val/test as a Sample."""
    samples = []
    for split in SPLITS:
        base = Path(root) / split
        if not base.is_dir():
            continue
        for class_dir in sorted(p for p in base.iterdir() if p.is_dir()):
            for path in sorted(class_dir.glob("*.npy")):
                row = manifest.lookup(rel(root, path)) or {}
                source = row.get("source") or "local"
                recorded = row.get("original") or ""
                legacy = recorded.startswith("augmented: ") and AUG_NAME.match(path.stem)
                if legacy:          # copy from the first generate_augmented.py: find its clip by file name
                    clip = manifest.lookup(f"{split}/{class_dir.name}/{legacy.group('parent')}.npy") or {}
                    recorded = AUGMENTED_FROM + (clip.get("original") or f"{legacy.group('parent')}.npy")
                if recorded.startswith(AUGMENTED_FROM):         # a copy made by these scripts
                    parent = recorded[len(AUGMENTED_FROM):].split(OPS_SEP)[0]
                    stem = PureWindowsPath(parent).stem
                    match = AUG_NAME.match(stem)
                    family_stem, is_aug, ours = (match.group("parent") if match else stem), True, True
                    original = PureWindowsPath(parent).name
                else:
                    original = PureWindowsPath(recorded).name if recorded else path.name
                    stem = Path(original).stem
                    match = AUG_NAME.match(stem) or AUG_NAME.match(path.stem)
                    family_stem, is_aug, ours = (match.group("parent") if match else stem), bool(match), False
                samples.append(Sample(split, class_dir.name, path, original, source, is_aug,
                                      (class_dir.name, source, family_stem), ours))
    return samples


def free_name(folder, wanted):
    """wanted, or the next free 00000.npy-style name if wanted is taken."""
    if not (folder / wanted).exists():
        return wanted
    if Path(wanted).stem.startswith("aug_"):
        k = 1
        while (folder / f"{Path(wanted).stem}_{k}.npy").exists():
            k += 1
        return f"{Path(wanted).stem}_{k}.npy"
    used = {int(p.stem) for p in folder.glob("*.npy") if p.stem.isdigit()}
    k = 0
    while k in used:
        k += 1
    return f"{k:05d}.npy"


class Log:
    """CSV of every change, so --undo can reverse it."""

    def __init__(self, path):
        self.path = Path(path)

    def write(self, rows):
        new = not self.path.exists()
        with open(self.path, "a", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            if new:
                writer.writerow(["action", "from", "to"])
            writer.writerows(rows)

    def read(self):
        if not self.path.exists():
            return []
        with open(self.path, newline="", encoding="utf-8") as f:
            return list(csv.DictReader(f))


def move(root, sample, to_split, manifest, log_rows, dry_run):
    """Move one sample to another split (same class); returns the new path."""
    folder = Path(root) / to_split / sample.cls
    target = folder / free_name(folder, sample.path.name)
    if not dry_run:
        folder.mkdir(parents=True, exist_ok=True)
        shutil.move(str(sample.path), str(target))
        manifest.moved(rel(root, sample.path), rel(root, target), to_split)
        log_rows.append(["move", str(sample.path), str(target)])
    return target
