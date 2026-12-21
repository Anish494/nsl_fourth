"""
Cut the NSL23 "all letters in one video" recordings into one clip per letter and add them to nsl_dataset.

23 recordings (S3, S4, S5, S6, S9, S13, S14) show the whole consonant set (36) or vowel set (13) in one take.
The signer holds each letter briefly, then moves to the next. This script finds those holds with MediaPipe hand
tracking, labels them in chart order, and cuts a clip around each one.

Two steps, so nothing reaches the dataset before you've checked it:

  1) python split_continuous.py detect --src "D:\\Ruby\\downloads"
       Reads the 23 recordings from the NSL23 zips and writes, in nsl_split_review\\ (next to nsl_dataset):
         segments.csv          one row per clip: video, letter, start, end, keep   <- edit this if needed
         sheets\\<video>.jpg    contact sheet: a frame from each held letter, numbered and labelled
       Open each sheet next to the alphabet chart. If a letter is wrong, fix the row in segments.csv:
       change start_s/end_s, change the label, or set keep to 0 to drop the clip.

  2) python split_continuous.py cut --src "D:\\Ruby\\downloads"
       Cuts every row with keep = 1 into nsl_dataset\\<LETTER>\\, updates labels.csv and rebuilds nsl_dataset.zip.

Needs: pip install opencv-python numpy mediapipe
  The hand tracker uses mp.solutions.hands (MediaPipe 0.10.21 or older, the same API your extractor.py uses).
  With a newer MediaPipe, download hand_landmarker.task from Google's MediaPipe models page and pass
  --hand-model path\\to\\hand_landmarker.task.
Keep arrange_nsl23.py in the same folder: its zip reading and naming are reused.
"""

import argparse
import csv
import re
import shutil
import sys
import zipfile
from pathlib import Path, PurePosixPath

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import arrange_nsl23 as A  # noqa: E402

CONSONANT_ORDER = [c for c, _ in A.CONSONANTS]   # Table 1 order: KA, KHA, ... GYA (36)
VOWEL_ORDER = [v for v, _ in A.VOWELS]           # Table 2 order: A, AA, ... AH (13)
TRACK_FPS = 30          # analyse at most 30 frames a second
TRACK_WIDTH = 640       # frames are downscaled for tracking only; clips are cut from the original video


# ---------------------------------------------------------------- hand tracking

class HandTracker:
    """Returns, per frame, the 21 hand landmarks (x, y) of the signing hand, or None when no hand is visible."""

    def __init__(self, model_path=None):
        self.kind = None
        try:
            import mediapipe as mp
        except ImportError:
            sys.exit("MediaPipe is not installed: pip install mediapipe")
        if model_path:
            from mediapipe.tasks import python as mp_tasks
            from mediapipe.tasks.python import vision
            opts = vision.HandLandmarkerOptions(base_options=mp_tasks.BaseOptions(model_asset_path=str(model_path)),
                                                running_mode=vision.RunningMode.VIDEO, num_hands=2,
                                                min_hand_detection_confidence=0.5, min_tracking_confidence=0.5)
            self.mp = mp
            self.detector = vision.HandLandmarker.create_from_options(opts)
            self.kind = "tasks"
        elif hasattr(mp, "solutions"):
            self.detector = mp.solutions.hands.Hands(static_image_mode=False, max_num_hands=2, model_complexity=1,
                                                     min_detection_confidence=0.5, min_tracking_confidence=0.5)
            self.kind = "solutions"
        else:
            sys.exit(f"This MediaPipe ({mp.__version__}) has no mp.solutions. Either install the version your backend "
                     "uses (for example pip install mediapipe==0.10.21) or pass --hand-model hand_landmarker.task.")

    def __call__(self, rgb, t_ms):
        if self.kind == "solutions":
            res = self.detector.process(rgb)
            hands = res.multi_hand_landmarks or []
            pts = [np.array([[p.x, p.y] for p in h.landmark], np.float32) for h in hands]
        else:
            img = self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
            res = self.detector.detect_for_video(img, int(t_ms))
            pts = [np.array([[p.x, p.y] for p in h], np.float32) for h in res.hand_landmarks]
        if not pts:
            return None
        # NSL23 is one-handed: the signing hand is the one highest in the frame (the other usually rests low)
        return min(pts, key=lambda p: p[:, 1].mean())

    def close(self):
        self.detector.close()


def track(video_path, tracker):
    """Returns times (s), hand landmarks per analysed frame (None if absent), fps and frame count."""
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise IOError(f"Cannot open {video_path}")
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    stride = max(1, round(fps / TRACK_FPS))
    times, hands = [], []
    i = 0
    while True:
        ok = cap.grab()
        if not ok:
            break
        if i % stride == 0:
            ok, frame = cap.retrieve()
            if not ok:
                break
            h, w = frame.shape[:2]
            scale = TRACK_WIDTH / max(h, w)
            small = cv2.resize(frame, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA) if scale < 1 else frame
            t = i / fps
            hands.append(tracker(cv2.cvtColor(small, cv2.COLOR_BGR2RGB), t * 1000))
            times.append(t)
            if len(times) % 300 == 0:
                print(f"\r    tracked {t:6.1f} s", end="", flush=True)
        i += 1
    cap.release()
    print()
    return np.array(times), hands, fps, i


# ---------------------------------------------------------------- segmentation

def motion_curve(times, hands):
    """Per-frame motion of the signing hand: wrist movement plus change in hand shape.
    Shape matters: neighbouring letters are often signed in the same place with only the fingers changing."""
    n = len(times)
    speed = np.full(n, np.nan, np.float32)
    present = np.array([h is not None for h in hands])
    prev = None
    for i, h in enumerate(hands):
        if h is None:
            prev = None
            continue
        size = np.linalg.norm(h[9] - h[0]) + 1e-6            # wrist to middle-finger base: hand size
        shape = (h - h[0]) / size                             # finger positions relative to the wrist
        if prev is not None:
            dt = max(times[i] - prev[2], 1e-3)
            move = np.linalg.norm(h[0] - prev[0]) / size      # wrist travel, in hand sizes
            change = np.abs(shape - prev[1]).mean()           # finger shape change
            speed[i] = (move + change) / dt
        prev = (h[0], shape, times[i])
    # smooth over ~0.2 s, ignoring frames without a hand
    win = max(1, int(round(0.2 * len(times) / max(times[-1] - times[0], 1e-3))))
    valid = ~np.isnan(speed)
    filled = np.where(valid, speed, 0.0)
    k = np.ones(win) / win
    num = np.convolve(filled, k, mode="same")
    den = np.convolve(valid.astype(float), k, mode="same")
    smooth = np.where(den > 0, num / np.maximum(den, 1e-6), np.nan)
    return smooth, present


def _fill_gaps(times, speed, present, max_gap=0.3):
    """Short hand dropouts (tracking blips) are bridged by interpolation. Long ones (hand lowered or out of frame)
    count as strong movement, which makes them natural boundaries between letters."""
    s = speed.astype(np.float64).copy()
    bad = np.isnan(s)
    if bad.all():
        return s
    high = np.nanpercentile(s, 95) * 1.5
    i = 0
    while i < len(s):
        if not bad[i]:
            i += 1
            continue
        j = i
        while j < len(s) and bad[j]:
            j += 1
        gap = times[min(j, len(s) - 1)] - times[i]
        if 0 < i and j < len(s) and gap <= max_gap:
            s[i:j] = np.interp(times[i:j], [times[i - 1], times[j]], [s[i - 1], s[j]])
        else:
            s[i:j] = high
        i = j
    return s


def find_holds(times, speed, present, n_expected, min_gap=0.4, min_hold=0.2):
    """Splits the recording into exactly n_expected letters.

    The letters are separated by movement, so the n-1 boundaries are chosen among the peaks of the motion curve.
    Dynamic programming picks the set of peaks that is strongest overall, at least min_gap seconds apart, with a
    mild preference for letters of similar length. That prior matters when one transition leaves almost no motion
    (two neighbouring letters signed in the same place with a small finger change): the long segment is split
    near its middle instead of an error shifting every later letter by one.
    Returns (holds, boundaries, span, note): holds are (start_i, end_i) of the stillest part of each letter."""
    s = _fill_gaps(times, speed, present)
    ok = present & ~np.isnan(speed)
    if ok.sum() < 10:
        return [], [], None, "no hand found"
    dt = float(np.median(np.diff(times)))
    # The active span: from the first moment the hand is held still to the last (skips raising/lowering the hand)
    calm = ok & (s <= np.nanpercentile(s[ok], 50))
    min_len = max(2, int(round(min_hold / dt)))
    runs, st = [], None
    for i, c in enumerate(np.append(calm, False)):
        if c and st is None:
            st = i
        elif not c and st is not None:
            if i - st >= min_len:
                runs.append((st, i - 1))
            st = None
    if not runs:
        return [], [], None, "no held letters found"
    a, b = runs[0][0], runs[-1][1]
    k = n_expected - 1
    noise = float(np.nanmedian(s[ok])) or 1e-6
    peaks = [i for i in range(a + 1, b) if s[i] >= s[i - 1] and s[i] > s[i + 1] and s[i] > noise]
    pt = np.array([times[i] for i in peaks], float)
    ph = np.array([s[i] / noise for i in peaks], float)          # peak height in multiples of the noise level
    note = ""
    ta, tb = times[a], times[b]
    L = (tb - ta) / n_expected                                     # typical time per letter in this recording
    LAM = 1.5
    cost = lambda d: LAM * np.log(np.maximum(d, 1e-3) / L) ** 2    # letters far shorter/longer than usual cost more
    if k == 0:
        bounds = []
    else:
        use = (pt - ta >= min_gap) & (tb - pt >= min_gap)
        peaks, pt, ph = [p for p, u in zip(peaks, use) if u], pt[use], ph[use]
        P = len(peaks)
        if P < k:
            return [], [], None, f"only {P + 1} letters could be separated, expected {n_expected} - check by hand"
        # best[j, i]: best score with boundary j placed at peak i (boundaries 0..k-1, in time order)
        NEG = -1e18
        best = np.full((k, P), NEG)
        back = np.full((k, P), -1, int)
        best[0] = ph - cost(pt - ta)
        gap = pt[None, :] - pt[:, None]                            # gap[i', i] = pt[i] - pt[i']
        allowed = gap >= min_gap
        trans = np.where(allowed, -cost(np.where(allowed, gap, 1.0)), NEG)
        for j in range(1, k):
            cand = best[j - 1][:, None] + trans                     # [i', i]
            back[j] = np.argmax(cand, axis=0)
            best[j] = cand[back[j], np.arange(P)] + ph
        final = best[k - 1] - cost(tb - pt)
        i = int(np.argmax(final))
        if final[i] <= NEG / 2:
            return [], [], None, f"couldn't place {n_expected} letters - check by hand"
        chosen = []
        for j in range(k - 1, -1, -1):
            chosen.append(peaks[i])
            i = back[j, i]
        bounds = sorted(chosen)
    # Inside each letter, the hold is the stillest window (about half a second, shorter for short letters)
    edges = [a] + bounds + [b]
    holds = []
    for x, y in zip(edges[:-1], edges[1:]):
        lo, hi = (x + 1 if x != a else x), (y - 1 if y != b else y)
        lo, hi = min(lo, hi), max(lo, hi)
        w = max(1, min(int(round(0.5 / dt)), int((hi - lo + 1) * 0.6)))
        seg = s[lo:hi + 1]
        if len(seg) <= w:
            holds.append((lo, hi))
            continue
        means = np.convolve(seg, np.ones(w) / w, mode="valid")
        m = int(np.argmin(means))
        holds.append((lo + m, lo + m + w - 1))
    # Very weak boundaries are worth a look: the movement between those letters barely rose above the noise
    if bounds:
        weak = sum(1 for i in bounds if s[i] < noise * 1.5)
        if weak:
            note = f"{weak} boundar{'y' if weak == 1 else 'ies'} with very little movement - check those letters"
    return holds, bounds, (a, b), note


def clip_bounds(times, holds, bounds, span, duration, pad=0.35):
    """Clips run from boundary to boundary (the fastest moment of the movement between letters), so each clip
    includes forming the letter, like the single-letter videos. The first and last get a little padding."""
    a, b = span
    edges_t = [max(0.0, times[a] - pad)] + [times[i] for i in bounds] + [min(duration, times[b] + pad)]
    out = []
    for k, (hs, he) in enumerate(holds):
        out.append((round(float(edges_t[k]), 3), round(float(edges_t[k + 1]), 3),
                    round(float(times[hs]), 3), round(float(times[he]), 3)))
    return out


# ---------------------------------------------------------------- review sheet

def contact_sheet(video_path, rows, out_jpg, cols=6, cell=220):
    """Grid of one frame per clip (middle of the hold), with number, label and times, plus a motion strip."""
    cap = cv2.VideoCapture(str(video_path))
    tiles = []
    for r in rows:
        t = (float(r["hold_start_s"]) + float(r["hold_end_s"])) / 2
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, frame = cap.read()
        if not ok:
            frame = np.zeros((cell, cell, 3), np.uint8)
        h, w = frame.shape[:2]
        s = cell / max(h, w)
        frame = cv2.resize(frame, (max(1, int(w * s)), max(1, int(h * s))), interpolation=cv2.INTER_AREA)
        tile = np.full((cell + 44, cell, 3), 255, np.uint8)
        y0, x0 = (cell - frame.shape[0]) // 2, (cell - frame.shape[1]) // 2
        tile[y0:y0 + frame.shape[0], x0:x0 + frame.shape[1]] = frame
        cv2.putText(tile, f"{r['index']}. {r['label']}", (6, cell + 18), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (20, 20, 20), 2, cv2.LINE_AA)
        cv2.putText(tile, f"{float(r['start_s']):.1f}-{float(r['end_s']):.1f}s", (6, cell + 38), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (90, 90, 90), 1, cv2.LINE_AA)
        tiles.append(tile)
    cap.release()
    if not tiles:
        return
    while len(tiles) % cols:
        tiles.append(np.full_like(tiles[0], 255))
    grid = np.vstack([np.hstack(tiles[i:i + cols]) for i in range(0, len(tiles), cols)])
    cv2.imwrite(str(out_jpg), grid, [cv2.IMWRITE_JPEG_QUALITY, 85])


# ---------------------------------------------------------------- steps

FIELDS = ["video", "volunteer", "condition", "kind", "index", "label", "start_s", "end_s",
          "hold_start_s", "hold_end_s", "keep", "note"]


def extract_continuous(src, work):
    """Copies the 23 all-letters recordings out of the zips once (they're needed as real files for OpenCV)."""
    work.mkdir(parents=True, exist_ok=True)
    found = []
    for zpath, member in A.iter_sources(src, []):
        parts = PurePosixPath(member.filename).parts
        status, _, info = A.classify(parts[:-1], parts[-1])
        if status != "continuous":
            continue
        dest = work / f"{info['volunteer']}_{info['condition'] or 'NA'}__{A.VOLUNTEER_PREFIX.sub('', parts[-1])}"
        if not (dest.exists() and dest.stat().st_size == member.file_size):
            with zipfile.ZipFile(zpath) as zf, zf.open(member) as fsrc, open(dest, "wb") as fdst:
                shutil.copyfileobj(fsrc, fdst, 8 * 1024 * 1024)
        found.append((dest, info))
    return found


def detect(args, tracker_factory=HandTracker):
    out_root = Path(args.out or args.src)
    review = out_root / "nsl_split_review"
    sheets = review / "sheets"
    sheets.mkdir(parents=True, exist_ok=True)
    videos = extract_continuous(args.src, review / "videos")
    print(f"\n{len(videos)} all-letters recordings\n")
    tracker = tracker_factory(args.hand_model)
    rows = []
    try:
        for path, info in videos:
            kind = info["kind"] or ("vowel" if "vowel" in path.name.lower() else "consonant")
            order = VOWEL_ORDER if kind == "vowel" else CONSONANT_ORDER
            print(f"  {path.name}  ({kind}, expecting {len(order)} letters)")
            times, hands, fps, frames = track(path, tracker)
            if len(times) < 10:
                print("    too short to read, skipped")
                continue
            speed, present = motion_curve(times, hands)
            holds, bounds_i, span, note = find_holds(times, speed, present, len(order))
            bounds = clip_bounds(times, holds, bounds_i, span, frames / fps) if holds else []
            if not holds:
                print(f"    {note}: skipped, check this recording by hand")
                continue
            print(f"    hand visible in {present.mean() * 100:.0f}% of frames · {len(holds)} letters found"
                  + (f" · {note}" if note else ""))
            vid_rows = []
            for k, (s, e, hs, he) in enumerate(bounds):
                vid_rows.append({"video": path.name, "volunteer": info["volunteer"], "condition": info["condition"],
                                 "kind": kind, "index": k + 1, "label": order[k] if k < len(order) else "?",
                                 "start_s": s, "end_s": e, "hold_start_s": hs, "hold_end_s": he,
                                 "keep": 1, "note": note})
            contact_sheet(path, vid_rows, sheets / f"{path.stem}.jpg")
            rows += vid_rows
    finally:
        tracker.close()
    csv_path = review / "segments.csv"
    with open(csv_path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(rows)
    flagged = sorted({r["video"] for r in rows if r["note"]})
    print(f"\nReview files: {review}\n  segments.csv ({len(rows)} clips)\n  sheets\\ (one picture per recording)")
    if flagged:
        print("Recordings to look at most carefully:")
        for v in flagged:
            print("  " + v)
    print("\nCheck each sheet against the alphabet chart, edit segments.csv if needed, then run the 'cut' step.")


def cut(args):
    out_root = Path(args.out or args.src)
    review = out_root / "nsl_split_review"
    dataset = out_root / "nsl_dataset"
    csv_path = review / "segments.csv"
    if not csv_path.exists():
        sys.exit(f"{csv_path} not found. Run the detect step first.")
    with open(csv_path, newline="", encoding="utf-8-sig") as f:
        rows = [r for r in csv.DictReader(f) if str(r.get("keep", "1")).strip() == "1"]
    valid = A.CONSONANT_NAMES | A.VOWEL_NAMES
    bad = [r for r in rows if r["label"].strip().upper() not in valid]
    if bad:
        sys.exit("These rows have labels that aren't letter folders; fix or set keep to 0:\n"
                 + "\n".join(f"  {r['video']} #{r['index']}: {r['label']}" for r in bad))
    by_video = {}
    for r in rows:
        by_video.setdefault(r["video"], []).append(r)
    written = 0
    for video, vrows in by_video.items():
        path = review / "videos" / video
        cap = cv2.VideoCapture(str(path))
        if not cap.isOpened():
            print(f"  cannot open {path}, skipped")
            continue
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        for r in sorted(vrows, key=lambda r: float(r["start_s"])):
            label = r["label"].strip().upper()
            stem = Path(video).stem
            name = f"{stem}__{label}_{int(r['index']):02d}.mp4"
            dest = dataset / label / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            if dest.exists():
                written += 1
                continue
            start_f, end_f = int(float(r["start_s"]) * fps), int(np.ceil(float(r["end_s"]) * fps))
            cap.set(cv2.CAP_PROP_POS_FRAMES, start_f)
            writer = None
            for _ in range(max(1, end_f - start_f)):
                ok, frame = cap.read()
                if not ok:
                    break
                if args.max_side and max(frame.shape[:2]) > args.max_side:
                    s = args.max_side / max(frame.shape[:2])
                    frame = cv2.resize(frame, (int(frame.shape[1] * s) // 2 * 2, int(frame.shape[0] * s) // 2 * 2), interpolation=cv2.INTER_AREA)
                if writer is None:
                    writer = cv2.VideoWriter(str(dest), cv2.VideoWriter_fourcc(*"mp4v"), fps, (frame.shape[1], frame.shape[0]))
                writer.write(frame)
            if writer is not None:
                writer.release()
                written += 1
            print(f"\r  clips written {written}/{len(rows)}", end="", flush=True)
        cap.release()
    print()

    # labels.csv with the new totals
    counts = {cls: sum(1 for p in (dataset / cls).glob("*") if p.is_file()) for cls in valid if (dataset / cls).exists()}
    with open(dataset / "labels.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["folder", "letter", "type", "videos"])
        for cls, letter in A.CONSONANTS:
            w.writerow([cls, letter, "consonant", counts.get(cls, 0)])
        for cls, letter in A.VOWELS:
            w.writerow([cls, letter, "vowel", counts.get(cls, 0)])
    print(f"Clips added to {dataset}")

    if not args.no_zip:
        zip_path = out_root / "nsl_dataset.zip"
        files = sorted(p for p in dataset.rglob("*") if p.is_file())
        tmp = zip_path.with_suffix(".zip.tmp")
        with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_STORED, allowZip64=True) as zf:
            for i, p in enumerate(files, 1):
                zf.write(p, p.relative_to(out_root).as_posix())
                if i % 50 == 0 or i == len(files):
                    print(f"\r  zipped {i}/{len(files)}", end="", flush=True)
        tmp.replace(zip_path)
        print(f"\nZip rebuilt: {zip_path} ({zip_path.stat().st_size / 1e9:.2f} GB)")


def main():
    ap = argparse.ArgumentParser(description="Split NSL23 all-letters recordings into single-letter clips.")
    ap.add_argument("step", choices=["detect", "cut"])
    ap.add_argument("--src", required=True, help="folder with the NSL23 zips (same as for arrange_nsl23.py)")
    ap.add_argument("--out", help="folder containing nsl_dataset (default: --src)")
    ap.add_argument("--hand-model", help="hand_landmarker.task, only needed with MediaPipe versions without mp.solutions")
    ap.add_argument("--max-side", type=int, default=1920, help="downscale cut clips so the longer side is at most this (0 = keep original)")
    ap.add_argument("--no-zip", action="store_true", help="don't rebuild nsl_dataset.zip after cutting")
    args = ap.parse_args()
    detect(args) if args.step == "detect" else cut(args)


if __name__ == "__main__":
    main()
