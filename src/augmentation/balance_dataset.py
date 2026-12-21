"""Step 1: keep augmented samples in train only, then fill val and test to the same size for every class.

    python src/augmentation/balance_dataset.py            dry run: show what would move
    python src/augmentation/balance_dataset.py --apply    move the files
    python src/augmentation/balance_dataset.py --undo     move everything back (uses balance_log.csv)

Rules (as in the old project, plus the leakage fix):
1. Augmented samples (the old word augmentations) are moved to train, and so is the original each was made from.
   An original that has augmented copies is never used for val or test.
2. val and test of each class are filled with random ORIGINAL samples moved from train, up to 39 each
   (EVAL_TARGET) but never more than 15 % of that class's original clips (EVAL_SHARE), so the originals stay
   about 70 : 15 : 15. Files already in val and test stay. Nothing is copied, nothing is deleted.
3. At least MIN_TRAIN_ORIGINALS originals always stay in train, to augment from.
Then run generate_augmented.py.
"""

import argparse
import random
from collections import defaultdict
from pathlib import Path

from dataset_tools import DATASET_ROOT, EVAL_SHARE, EVAL_TARGET, RANDOM_SEED, Log, Manifest, move, rel, scan

MIN_TRAIN_ORIGINALS = 5        # never leave fewer originals than this in train to augment from


def balance(root, eval_target, seed, dry_run):
    manifest = Manifest(root)
    samples = scan(root, manifest)
    if not samples:
        raise SystemExit(f"no .npy files found under {root}\\train|val|test")
    rng = random.Random(seed)
    log_rows, report, short = [], [], []

    # 1. families with augmented copies go to train
    aug_families = {s.family for s in samples if s.is_aug}
    leak = [s for s in samples if s.split != "train" and s.family in aug_families]
    for s in leak:
        s.path, s.split = move(root, s, "train", manifest, log_rows, dry_run), "train"
    print(f"augmented samples or their originals in val/test moved to train: {len(leak)}")

    # 2. fill val and test
    by_class = defaultdict(list)
    for s in samples:
        by_class[s.cls].append(s)
    for cls in sorted(by_class):
        group = by_class[cls]
        originals = sum(1 for s in group if not s.is_aug)
        target = min(eval_target, round(EVAL_SHARE * originals))
        have = {split: sum(1 for s in group if s.split == split) for split in ("val", "test")}
        need = {split: max(0, target - have[split]) for split in ("val", "test")}
        donors = [s for s in group if s.split == "train" and not s.is_aug and s.family not in aug_families]
        rng.shuffle(donors)
        train_originals = sum(1 for s in group if s.split == "train" and not s.is_aug)
        spare = max(0, min(len(donors), train_originals - MIN_TRAIN_ORIGINALS))
        status = f"target {target}"
        if sum(need.values()) > spare:                       # share what there is, val first
            short.append(f"{cls}: wanted {sum(need.values())} more for val/test, could move {spare}")
            need["val"] = min(need["val"], (spare + 1) // 2)
            need["test"] = min(need["test"], spare - need["val"])
            status += ", short"
        for split in ("val", "test"):
            for s in donors[:need[split]]:
                s.path, s.split = move(root, s, split, manifest, log_rows, dry_run), split
            donors = donors[need[split]:]
        count = {split: sum(1 for s in group if s.split == split) for split in ("train", "val", "test")}
        aug = sum(1 for s in group if s.is_aug)
        report.append(f"{cls:<16}{count['train']:>7}{aug:>8}{count['val']:>6}{count['test']:>6}   {status}")

    print(f"\n{'class':<16}{'train':>7}{'(aug)':>8}{'val':>6}{'test':>6}")
    print("\n".join(report))
    if short:
        print("\nnot enough original clips in train for the target:\n  " + "\n  ".join(short))
    if dry_run:
        print("\nDRY RUN: nothing moved. Run again with --apply.")
        return
    Log(Path(root) / "balance_log.csv").write(log_rows)
    manifest.save()
    print(f"\nmoved {len(log_rows)} files. Next: python src/augmentation/generate_augmented.py")


def undo(root):
    log = Log(Path(root) / "balance_log.csv")
    rows = log.read()
    manifest = Manifest(root)
    for row in reversed(rows):
        src, dst = Path(row["from"]), Path(row["to"])
        if row["action"] == "move" and dst.exists() and not src.exists():
            src.parent.mkdir(parents=True, exist_ok=True)
            dst.rename(src)
            manifest.moved(rel(root, dst), rel(root, src), rel(root, src).split("/")[0])
    manifest.save()
    log.path.unlink(missing_ok=True)
    print(f"undone: {len(rows)} moves")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--undo", action="store_true")
    parser.add_argument("--root", type=Path, default=DATASET_ROOT)
    parser.add_argument("--target", type=int, default=EVAL_TARGET, help="val and test size per class")
    parser.add_argument("--seed", type=int, default=RANDOM_SEED)
    args = parser.parse_args()
    print(f"dataset: {args.root}")
    if args.undo:
        undo(args.root)
    else:
        balance(args.root, args.target, args.seed, dry_run=not args.apply)


if __name__ == "__main__":
    main()
