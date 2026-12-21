# src/preprocessing/normalize_dataset.py
"""Converts raw 291-dim landmark clips in Dataset into body-relative features in final_normalized_dataset.

    python src/preprocessing/normalize_dataset.py
    python src/preprocessing/normalize_dataset.py --overwrite      replace an existing output folder

Same normalization as before (features.normalize_sequence, 291 -> 199 values per frame); it is the same code
the app uses for live prediction, so training and the app see identical features.
Dataset is only read. The output keeps the split/class/file layout, and the dataset's files next to the
splits (class_mapping.json, split_manifest.csv, split_report.txt, ...) are copied with it.
Dataset\\_unused (extra files set aside by balance_and_augment.py) is not part of the dataset and is skipped.
"""

import argparse
import json
import shutil
import sys
from pathlib import Path

import numpy as np

sys.path.append(str(Path(__file__).resolve().parents[2]))   # project root, so `src` imports work as a script

from src.preprocessing.features import normalize_sequence, NORM_DIM

PROJECT_ROOT = Path(__file__).resolve().parents[2]          # D:\Ruby\nsl_fourth

INPUT_DIR = PROJECT_ROOT / "Dataset"
OUTPUT_DIR = PROJECT_ROOT / "final_normalized_dataset"

RAW_DIM = 291
SPLITS = ("train", "val", "test")

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")                # Nepali class names in the Windows terminal


def normalize_file(src, dst):
    """Normalizes one clip; returns an error message, or None on success."""

    seq = np.load(src, allow_pickle=False)

    if seq.ndim != 2 or seq.shape[1] != RAW_DIM or len(seq) == 0:
        return f"bad shape {seq.shape}"

    out = normalize_sequence(seq)

    if out.shape[1] != NORM_DIM or not np.isfinite(out).all():
        return "non-finite or wrong-width output"

    dst.parent.mkdir(parents=True, exist_ok=True)
    np.save(dst, out)

    return None


def normalize_dataset(input_dir=INPUT_DIR, output_dir=OUTPUT_DIR, overwrite=False):
    """Normalizes every split, keeping the split/class/file layout."""

    if not input_dir.exists():
        raise FileNotFoundError(input_dir)

    if output_dir.exists() and any(output_dir.rglob("*.npy")):
        if not overwrite:
            raise FileExistsError(
                f"{output_dir} already has clips. Use --overwrite (or delete it) so stale files are not mixed in."
            )
        shutil.rmtree(output_dir)

    output_dir.mkdir(parents=True, exist_ok=True)
    problems = []
    counts = {}

    print(f"{'Split':<8}{'Found':>8}{'Written':>10}{'Skipped':>10}")
    print("-" * 36)

    for split in SPLITS:
        files = sorted((input_dir / split).glob("*/*.npy"))
        written = 0

        for src in files:
            error = normalize_file(src, output_dir / src.relative_to(input_dir))

            if error:
                problems.append((src, error))
            else:
                written += 1
                counts.setdefault(src.parent.name, {}).setdefault(split, 0)
                counts[src.parent.name][split] += 1

        print(f"{split:<8}{len(files):>8}{written:>10}{len(files) - written:>10}")

    for src, error in problems[:20]:
        print(f"  skipped {src.relative_to(input_dir)}: {error}")
    if len(problems) > 20:
        print(f"  ... and {len(problems) - 20} more")

    # keep the dataset's own files (class mapping, manifest, reports) with the normalized copy
    copied = []
    for item in sorted(input_dir.iterdir()):
        if item.is_file():
            shutil.copy2(item, output_dir / item.name)
            copied.append(item.name)

    info = {
        "feature_dim": NORM_DIM, "raw_dim": RAW_DIM, "normalizer": "normalize_sequence",
        "source": str(input_dir), "classes": len(counts), "skipped": len(problems),
        "per_class": counts,
    }

    with (output_dir / "feature_info.json").open("w", encoding="utf-8") as file:
        json.dump(info, file, ensure_ascii=False, indent=2)

    print(f"\nCopied with it: {', '.join(copied) or 'nothing'}")
    print(f"Feature dim: {RAW_DIM} -> {NORM_DIM}. Output: {output_dir}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--input", type=Path, default=INPUT_DIR)
    parser.add_argument("--output", type=Path, default=OUTPUT_DIR)
    parser.add_argument("--overwrite", action="store_true")
    args = parser.parse_args()
    normalize_dataset(args.input, args.output, args.overwrite)
