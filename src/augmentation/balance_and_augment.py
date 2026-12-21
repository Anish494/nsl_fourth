"""Make every class exactly 70 : 15 : 15 and the same size: 224 train, 48 val, 48 test (320 per class).

    python src/augmentation/balance_and_augment.py              dry run: show what will happen per class
    python src/augmentation/balance_and_augment.py --apply
    python src/augmentation/balance_and_augment.py --undo       reverse everything this script did
    python src/augmentation/balance_and_augment.py --total 340  -> 238 / 51 / 51 (total must be a multiple of 20)

Works on the dataset as it is now (already balanced/augmented or not). For every class:
1. ORIGINAL clips are split 70 : 15 : 15 across train / val / test (as close as whole numbers allow).
   Old augmented word files and the clips they came from stay in train.
2. Each split is then filled to its target with augmented copies made ONLY from that split's own originals:
   train copies from train originals, val copies from val originals, test copies from test originals.
   So no clip, or copy of a clip, is ever in two splits.
3. Extra files (a class with more than 320 clips, or more copies than needed) are not deleted: they are moved
   to Dataset\\_unused\\ and can be brought back with --undo.
The report shows, per split, how many files are originals and how many are copies, for your project report.
Use the same transforms as before (augment_transforms.py, 2 random ones per copy).
"""

import argparse
import random
from collections import defaultdict
from pathlib import Path

import numpy as np

from augment_transforms import apply_random_augmentation
from dataset_tools import DATASET_ROOT, RANDOM_SEED, SPLITS, Log, Manifest, move, rel, scan

RATIOS = {"train": 0.70, "val": 0.15, "test": 0.15}
MIN_ORIGINALS = 5          # a class needs at least this many real clips (one per eval split + train)


def targets(total):
    val = test = round(total * RATIOS["val"])
    return {"train": total - val - test, "val": val, "test": test}


def original_split(n, final):
    """How many of n originals go to each split: 70 : 15 : 15, at least 1 each, never more than the target."""
    val = test = max(1, round(n * RATIOS["val"]))
    val, test = min(val, final["val"]), min(test, final["test"])
    return {"train": n - val - test, "val": val, "test": test}


def run(root, total, seed, dry_run):
    final = targets(total)
    manifest = Manifest(root)
    samples = scan(root, manifest)
    if not samples:
        raise SystemExit(f"no .npy files under {root}")
    rng, nrng = random.Random(seed), np.random.default_rng(seed)
    log, report, problems = [], [], []

    def relocate(s, to):
        s.path, s.split = move(root, s, to, manifest, log, dry_run), to

    by_class = defaultdict(list)
    for s in samples:
        by_class[s.cls].append(s)

    for cls in sorted(by_class):
        group = by_class[cls]
        aug_families = {s.family for s in group if s.is_aug and not s.ours}      # old copies: clip locked to train
        originals = [s for s in group if not s.is_aug]
        if len(originals) < MIN_ORIGINALS:
            problems.append(f"{cls}: only {len(originals)} real clips, left as it is (need {MIN_ORIGINALS})")
            continue

        # 1. originals 70:15:15; families with old copies are train-only
        for s in group:
            if s.split != "train" and s.family in aug_families:
                relocate(s, "train")
        want = original_split(len(originals), final)
        locked = [s for s in originals if s.family in aug_families]
        if len(locked) > want["train"]:
            want["train"] = len(locked)
            spare = len(originals) - len(locked)
            want["val"] = min(want["val"], spare // 2)
            want["test"] = min(want["test"], spare - want["val"])
            problems.append(f"{cls}: most real clips have old copies (train only); val/test get {want['val']}/{want['test']} real clips")
        for split in ("val", "test"):                       # too many originals in val/test -> train
            here = [s for s in originals if s.split == split]
            rng.shuffle(here)
            for s in here[want[split]:]:
                relocate(s, "train")
        for split in ("val", "test"):                       # too few -> from train (never locked ones)
            have = sum(1 for s in originals if s.split == split)
            donors = [s for s in originals if s.split == "train" and s.family not in aug_families]
            rng.shuffle(donors)
            for s in donors[:max(0, want[split] - have)]:
                relocate(s, split)

        # copies follow the split of the clip they were made from (old copies with no clip found: train)
        home = {s.family: s.split for s in originals}
        for s in group:
            if s.is_aug and s.split != home.get(s.family, "train"):
                relocate(s, home.get(s.family, "train"))

        # 2./3. each split to its exact target
        row = {}
        for split in SPLITS:
            orig = [s for s in originals if s.split == split]
            copies = [s for s in group if s.is_aug and s.split == split]
            rng.shuffle(orig)
            if len(orig) > final[split]:                    # more real clips than the target
                for s in orig[final[split]:]:
                    relocate(s, f"_unused/{split}")
                orig = orig[:final[split]]
            room = final[split] - len(orig)
            rng.shuffle(copies)
            for s in copies[room:]:                         # more copies than needed
                relocate(s, f"_unused/{split}")
            copies = copies[:room]
            make = room - len(copies)
            if make and not orig:
                problems.append(f"{cls}/{split}: no real clips to make copies from")
                make = 0
            if make and not dry_run:
                folder = Path(root) / split / cls
                folder.mkdir(parents=True, exist_ok=True)
                index, made = 1, 0
                while made < make:
                    src = orig[int(nrng.integers(len(orig)))]
                    out = folder / f"aug_{src.path.stem}_{index:05d}.npy"
                    index += 1
                    if out.exists():
                        continue
                    seq, names = apply_random_augmentation(np.load(src.path, allow_pickle=False), nrng)
                    np.save(out, seq.astype(np.float32))
                    manifest.added(rel(root, out), split, cls, rel(root, src.path), names)
                    log.append(["create", str(src.path), str(out)])
                    made += 1
            row[split] = (len(orig), len(copies) + make)
        report.append((cls, row))

    print(f"target per class: train {final['train']}, val {final['val']}, test {final['test']} "
          f"(= {total}, 70 : 15 : 15)\n")
    print(f"{'class':<16}" + "".join(f"{s + ' real+copies':>22}" for s in SPLITS))
    totals = defaultdict(lambda: [0, 0])
    for cls, row in report:
        cells = []
        for s in SPLITS:
            o, c = row[s]
            totals[s][0] += o
            totals[s][1] += c
            cells.append(f"{o:>9} + {c:<5}= {o + c:<4}")
        print(f"{cls:<16}" + "".join(f"{c:>22}" for c in cells))
    n = sum(sum(v) for v in totals.values())
    print("\n" + "   ".join(f"{s}: {sum(totals[s])} ({sum(totals[s]) / max(n, 1):.0%}, {totals[s][0]} real)" for s in SPLITS))
    if problems:
        print("\nnotes:\n  " + "\n  ".join(problems))
    if dry_run:
        print("\nDRY RUN: nothing changed. Run again with --apply.")
        return
    Log(Path(root) / "final_balance_log.csv").write(log)
    manifest.save()
    print(f"\ndone: {sum(1 for r in log if r[0] == 'move')} moved, {sum(1 for r in log if r[0] == 'create')} copies made")


def undo(root):
    log = Log(Path(root) / "final_balance_log.csv")
    rows = log.read()
    manifest = Manifest(root)
    for row in reversed(rows):
        src, dst = Path(row["from"]), Path(row["to"])
        if row["action"] == "create" and dst.exists():
            manifest.removed(rel(root, dst))
            dst.unlink()
        elif row["action"] == "move" and dst.exists() and not src.exists():
            src.parent.mkdir(parents=True, exist_ok=True)
            dst.rename(src)
            manifest.moved(rel(root, dst), rel(root, src), rel(root, src).split("/")[0])
    manifest.save()
    log.path.unlink(missing_ok=True)
    print(f"undone: {len(rows)} changes")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--undo", action="store_true")
    parser.add_argument("--total", type=int, default=320, help="files per class; multiple of 20 (320 = 224/48/48)")
    parser.add_argument("--root", type=Path, default=DATASET_ROOT)
    parser.add_argument("--seed", type=int, default=RANDOM_SEED)
    args = parser.parse_args()
    if args.total % 20:
        parser.error("--total must be a multiple of 20 so that 70 : 15 : 15 comes out in whole files")
    if not 220 <= targets(args.total)["train"] <= 240:
        print(f"note: train will be {targets(args.total)['train']} per class")
    print(f"dataset: {args.root}")
    if args.undo:
        undo(args.root)
    else:
        run(args.root, args.total, args.seed, dry_run=not args.apply)


if __name__ == "__main__":
    main()
