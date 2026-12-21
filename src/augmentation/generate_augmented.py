"""Step 2: augment train until every class has TRAIN_TARGET (182) samples. val and test are never touched.

    python src/augmentation/generate_augmented.py            dry run: show how many will be made
    python src/augmentation/generate_augmented.py --apply    write the files
    python src/augmentation/generate_augmented.py --undo     delete the files this script made

Same method as the old project: each new sample is a random train ORIGINAL of that class with two different
random transforms chained (speed, crop, frame dropout, noise, rotation, hand dropout; augment_transforms.py),
saved as aug_<original>_<00001>.npy. Augmented files already in train (the old word augmentations) count toward
the target and are never used as a source.
"""

import argparse
from collections import defaultdict
from pathlib import Path

import numpy as np

from augment_transforms import apply_random_augmentation
from dataset_tools import DATASET_ROOT, RANDOM_SEED, TRAIN_TARGET, Log, Manifest, rel, scan


def generate(root, target, seed, dry_run):
    manifest = Manifest(root)
    train = defaultdict(list)
    for s in scan(root, manifest):
        if s.split == "train":
            train[s.cls].append(s)
    rng = np.random.default_rng(seed)
    log_rows, results = [], []
    for cls in sorted(train):
        originals = [s for s in train[cls] if not s.is_aug]
        needed = max(0, target - len(train[cls]))
        made, ops = 0, defaultdict(int)
        if needed and originals and not dry_run:
            folder = Path(root) / "train" / cls
            index = 1
            while made < needed:
                source = originals[int(rng.integers(len(originals)))]
                seq = np.load(source.path, allow_pickle=False)
                augmented, names = apply_random_augmentation(seq, rng)
                output = folder / f"aug_{source.path.stem}_{index:05d}.npy"
                index += 1
                if output.exists():
                    continue
                np.save(output, augmented.astype(np.float32))
                manifest.added(rel(root, output), "train", cls, rel(root, source.path), names)
                log_rows.append(["create", str(source.path), str(output)])
                ops[names] += 1
                made += 1
        results.append((cls, len(originals), len(train[cls]) - len(originals),
                        needed if originals else 0, len(train[cls]) + (made if not dry_run else needed if originals else 0)))

    print(f"{'class':<16}{'originals':>10}{'old aug':>9}{'new aug':>9}{'final':>7}")
    for cls, orig, old, new, final in results:
        print(f"{cls:<16}{orig:>10}{old:>9}{new:>9}{final:>7}" + ("   <- no originals" if not orig else ""))
    print(f"\nclasses: {len(results)}   new samples: {sum(r[3] for r in results)}   "
          f"train total: {sum(r[4] for r in results)}")
    if dry_run:
        print("\nDRY RUN: nothing written. Run again with --apply.")
        return
    Log(Path(root) / "augment_log.csv").write(log_rows)
    manifest.save()


def undo(root):
    log = Log(Path(root) / "augment_log.csv")
    rows = [r for r in log.read() if r["action"] == "create"]
    manifest = Manifest(root)
    for row in rows:
        path = Path(row["to"])
        if path.exists():
            manifest.removed(rel(root, path))
            path.unlink()
    manifest.save()
    log.path.unlink(missing_ok=True)
    print(f"deleted {len(rows)} augmented files")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--undo", action="store_true")
    parser.add_argument("--root", type=Path, default=DATASET_ROOT)
    parser.add_argument("--target", type=int, default=TRAIN_TARGET, help="train size per class")
    parser.add_argument("--seed", type=int, default=RANDOM_SEED)
    args = parser.parse_args()
    print(f"dataset: {args.root}")
    if args.undo:
        undo(args.root)
    else:
        generate(args.root, args.target, args.seed, dry_run=not args.apply)


if __name__ == "__main__":
    main()
