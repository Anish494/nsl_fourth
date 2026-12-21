"""Turn a folder of sign videos into raw MediaPipe landmark clips for training.

Expected layout: one folder per class, in any order. With --labels, folder names are matched (ignoring
case) to a CSV with columns folder,letter[,type,videos], and the letter becomes the class name:

    dataset/
      KA/    video1.mp4  video2.mp4 ...        labels.csv:  folder,letter,type,videos
      KHA/   ...                                            KA,क,consonant,14
      A/     ...                                            A,अ,vowel,8
    (a sample can also be a folder of numbered frame images instead of a video)

Output, one .npy per sample, shape (frames, 291) float32, exactly what the live system sends:
pose 33 x (x, y, z, visibility, presence), then left hand 21 x (x, y, z), then right hand 21 x (x, y, z),
zero-filled when a part is missing. Normalisation is NOT done here: the training script applies
normalize_sequence() to each clip, the same function the server uses at prediction time.

    out/<folder>/<sample>.npy
    out/manifest.csv        path,label,frames,hand_frames,fps,source   (label = the letter, e.g. क)

Run from nsl-platform/ (so `app` is importable):

    python -m scripts.extract_landmarks D:\\dataset D:\\landmarks --labels D:\\dataset\\labels.csv
    python -m scripts.extract_landmarks D:\\dataset D:\\landmarks --labels D:\\dataset\\labels.csv --workers 4

Re-running skips samples that already have an .npy, so it can be stopped and resumed.
"""
import argparse
import csv
import sys
import unicodedata
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import cv2
import numpy as np

VIDEO_EXT = {".mp4", ".mov", ".avi", ".mkv", ".webm", ".m4v", ".3gp"}
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".bmp"}
RAW_DIM = 291


def folder_key(name: str) -> str:
    """Case-insensitive, and the same Unicode form for Devanagari that looks identical but is stored differently."""
    return unicodedata.normalize("NFC", name.strip()).upper()


def read_labels(path: Path):
    """labels.csv with columns folder,letter[,type,videos] -> {FOLDER: row}. Matching ignores case and order."""
    with path.open(encoding="utf-8-sig") as f:
        return {folder_key(r["folder"]): r for r in csv.DictReader(f)}


def find_samples(root: Path, labels: dict | None):
    """(folder, label, sample path) for every video file or frame folder under root/<folder>/.
    The label is the letter from labels.csv when given, otherwise the folder name."""
    samples, found = [], {}
    for folder in sorted(p for p in root.iterdir() if p.is_dir()):
        key = folder_key(folder.name)
        if labels is not None and key not in labels:
            print(f"  skipped folder {folder.name}: not in labels.csv", file=sys.stderr)
            continue
        label = unicodedata.normalize("NFC", labels[key]["letter"].strip()) if labels is not None else folder.name
        n = 0
        for item in sorted(folder.iterdir()):
            if item.is_file() and item.suffix.lower() in VIDEO_EXT:
                samples.append((folder.name, label, item)); n += 1
            elif item.is_dir() and any(f.suffix.lower() in IMAGE_EXT for f in item.iterdir()):
                samples.append((folder.name, label, item)); n += 1
            elif item.is_file() and item.suffix.lower() in IMAGE_EXT:
                print(f"  skipped single image {item} (the model needs a clip of frames)", file=sys.stderr)
        found[key] = n
    if labels is not None:
        for key, row in labels.items():
            want = int(row.get("videos") or 0)
            if key not in found:
                print(f"  missing folder for {key} ({row['letter']})", file=sys.stderr)
            elif want and found[key] != want:
                print(f"  {key} ({row['letter']}): found {found[key]} videos, labels.csv says {want}", file=sys.stderr)
    return samples


def frames_of(sample: Path):
    """Yields BGR frames as recorded (not mirrored), and returns the clip's fps."""
    if sample.is_dir():
        for f in sorted(p for p in sample.iterdir() if p.suffix.lower() in IMAGE_EXT):
            frame = cv2.imread(str(f))
            if frame is not None:
                yield frame
        return
    cap = cv2.VideoCapture(str(sample))   # OpenCV applies phone rotation metadata by default
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            yield frame
    finally:
        cap.release()


def video_fps(sample: Path) -> float:
    if sample.is_dir():
        return 0.0
    cap = cv2.VideoCapture(str(sample))
    fps = cap.get(cv2.CAP_PROP_FPS) or 0.0
    cap.release()
    return float(fps)


def trim_still(clip: np.ndarray, pad: int = 5) -> np.ndarray:
    """Cut the still frames before and after the sign, the way the live segmenter does
    (it starts when a raised hand moves, keeps 5 frames of pre-roll and 5 after the last motion)."""
    from app.sign_engine.config import load_config
    from app.sign_engine.segmenter import SignSegmenter

    seg = SignSegmenter(load_config())
    moving = []
    for f in clip:
        raised = seg._raised_hands(f)
        moving.append(any(raised) and seg._speed(f, raised) > seg.velocity_threshold)
        seg.prev = f
    idx = np.flatnonzero(moving)
    if len(idx) == 0:
        return clip                      # no clear motion (e.g. a held handshape): keep everything
    start, end = max(0, idx[0] - pad), min(len(clip), idx[-1] + 1 + pad)
    return clip[start:end]


def extract_one(folder: str, label: str, sample: Path, out_dir: Path, trim: bool, max_frames: int):
    # A new extractor per sample: Holistic tracks between frames, and that state must not leak across clips
    from app.sign_engine.extractor import LandmarkExtractor

    extractor = LandmarkExtractor()
    rows, hand_frames = [], 0
    try:
        for i, frame in enumerate(frames_of(sample)):
            if max_frames and i >= max_frames:
                break
            features, hand, _ = extractor.extract(frame)
            rows.append(features)
            hand_frames += int(hand)
    finally:
        extractor.close()

    clip = np.asarray(rows, np.float32).reshape(-1, RAW_DIM)
    if trim and len(clip):
        clip = trim_still(clip)

    target = out_dir / folder / f"{sample.stem}.npy"     # roman folder names keep paths simple on Windows
    target.parent.mkdir(parents=True, exist_ok=True)
    np.save(target, clip)
    return {
        "path": str(target.relative_to(out_dir)).replace("\\", "/"),
        "label": label,
        "frames": len(clip),
        "hand_frames": hand_frames,
        "fps": round(video_fps(sample), 2),
        "source": str(sample),
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dataset", type=Path, help="folder with one sub-folder per class")
    ap.add_argument("out", type=Path, help="where the .npy clips and manifest.csv go")
    ap.add_argument("--labels", type=Path, default=None,
                    help="CSV with folder,letter columns (e.g. KA,क): the letter becomes the class name")
    ap.add_argument("--trim", action="store_true",
                    help="cut still frames now (better: leave raw and use train_sign_model.py --trim)")
    ap.add_argument("--workers", type=int, default=1, help="parallel processes (each runs its own MediaPipe)")
    ap.add_argument("--max-frames", type=int, default=0, help="stop reading a video after this many frames (0 = all)")
    args = ap.parse_args()

    samples = find_samples(args.dataset, read_labels(args.labels) if args.labels else None)
    if not samples:
        sys.exit(f"No videos found under {args.dataset}/<folder>/")
    args.out.mkdir(parents=True, exist_ok=True)
    manifest = args.out / "manifest.csv"

    done = {}
    if manifest.exists():
        with manifest.open(encoding="utf-8") as f:
            done = {r["source"]: r for r in csv.DictReader(f)}
    todo = [(d, l, s) for d, l, s in samples if str(s) not in done or not (args.out / done[str(s)]["path"]).exists()]
    labels = sorted({l for _, l, _ in samples})
    print(f"{len(samples)} samples in {len(labels)} classes; {len(todo)} to extract, {len(samples) - len(todo)} already done")

    rows = [r for r in done.values() if (args.out / r["path"]).exists()]
    fields = ["path", "label", "frames", "hand_frames", "fps", "source"]

    def save():
        with manifest.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields)
            w.writeheader()
            w.writerows(sorted(rows, key=lambda r: r["path"]))

    with ProcessPoolExecutor(max_workers=max(1, args.workers)) as pool:
        jobs = {pool.submit(extract_one, d, l, s, args.out, args.trim, args.max_frames): s for d, l, s in todo}
        for n, job in enumerate(as_completed(jobs), 1):
            src = jobs[job]
            try:
                r = job.result()
            except Exception as e:      # one broken video shouldn't stop the run
                print(f"[{n}/{len(todo)}] FAILED {src}: {e}", file=sys.stderr)
                continue
            rows.append(r)
            warn = "  <- few hand frames, check this video" if r["hand_frames"] < max(5, r["frames"] // 4) else ""
            print(f"[{n}/{len(todo)}] {r['label']}/{Path(r['path']).name}: {r['frames']} frames, hands in {r['hand_frames']}{warn}")
            if n % 20 == 0:
                save()                 # progress survives a crash
    save()

    # Per-class summary
    counts = {}
    for r in rows:
        counts.setdefault(r["label"], []).append(int(r["frames"]))
    print("\nclass            samples  frames(min/median/max)")
    for label in sorted(counts):
        fr = counts[label]
        print(f"{label:<16} {len(fr):>7}  {min(fr)}/{int(np.median(fr))}/{max(fr)}")
    print(f"\nWrote {len(rows)} clips and {manifest}")


if __name__ == "__main__":
    main()
