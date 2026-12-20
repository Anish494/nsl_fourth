"""Train the sign Transformer on clips made by scripts/extract_landmarks.py.

Uses the same pieces as the live server, so a trained model drops straight in:
- normalize_sequence() from app/sign_engine/features.py (raw 291 -> 199 features per frame)
- SignLanguageTransformer from app/sign_engine/model.py, sizes from sign_model/config.yaml
- clips longer than fixed_length (100) are centre-cropped, shorter ones padded and masked, as in predictor.py

Output folder (default sign_model_new/): best_model.pth, class_mapping.json, config.yaml, report.txt.
To use it, copy those files into sign_model/ (back up the old ones first) and restart the backend.

Run from nsl-platform/:

    python -m scripts.train_sign_model D:\\landmarks
    python -m scripts.train_sign_model D:\\landmarks_mine D:\\landmarks_friend --out sign_model_alphabet --trim
    python -m scripts.train_sign_model D:\\landmarks --group "^(\\w+?)_"     # split by signer, see --group
"""
import argparse
import copy
import csv
import json
import math
import random
import re
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import yaml
from torch.utils.data import DataLoader, Dataset

from app.sign_engine.features import NORM_DIM, normalize_sequence
from app.sign_engine.model import SignLanguageTransformer

BASE_CONFIG = Path(__file__).resolve().parents[1] / "sign_model" / "config.yaml"


# ---------- data ----------

def load_manifest(roots: list[Path], min_frames: int):
    """Reads manifest.csv from each landmarks folder (e.g. one per person who ran the extraction).
    Each row remembers its folder, so the same file name in two folders is no problem."""
    rows = []
    for root in roots:
        with (root / "manifest.csv").open(encoding="utf-8") as f:
            part = [{**r, "root": str(root)} for r in csv.DictReader(f)]
        print(f"{root}: {len(part)} clips")
        rows += part
    keep = [r for r in rows if int(r["frames"]) >= min_frames and int(r["hand_frames"]) > 0]
    if len(keep) < len(rows):
        print(f"Dropped {len(rows) - len(keep)} clips that are too short or have no hands")
    return keep


def split(rows, val_frac: float, group: str | None, seed: int):
    """Stratified split per class. With --group, all clips of one group (e.g. one signer) stay on the same
    side, so validation measures new people rather than near-copies of training clips."""
    rng = random.Random(seed)
    by_label = defaultdict(list)
    for r in rows:
        by_label[r["label"]].append(r)
    train, val = [], []
    for label, items in by_label.items():
        if group:
            key = lambda r: (m.group(1) if (m := re.search(group, Path(r["path"]).name)) else Path(r["path"]).stem)
            groups = defaultdict(list)
            for r in items:
                groups[key(r)].append(r)
            names = sorted(groups)
            rng.shuffle(names)
            n_val = max(1, round(len(names) * val_frac)) if len(names) > 1 else 0
            for i, g in enumerate(names):
                (val if i < n_val else train).extend(groups[g])
        else:
            items = items[:]
            rng.shuffle(items)
            n_val = max(1, round(len(items) * val_frac)) if len(items) > 1 else 0
            val += items[:n_val]
            train += items[n_val:]
    return train, val


def augment_raw(clip: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Augment the RAW landmarks (before normalisation): speed change, dropped frames, small rotation/scale.
    No left/right mirroring: which hand signs matters."""
    T = len(clip)
    # speed: resample to 80-120% length
    new_t = max(4, int(round(T * rng.uniform(0.8, 1.2))))
    idx = np.clip(np.round(np.linspace(0, T - 1, new_t)).astype(int), 0, T - 1)
    clip = clip[idx].copy()
    # randomly drop up to 10% of frames (like a slow camera)
    if len(clip) > 10:
        keep = rng.random(len(clip)) > rng.uniform(0, 0.1)
        if keep.sum() >= 4:
            clip = clip[keep]
    # small in-plane rotation and scale of x,y around the image centre, applied to every present point
    angle = math.radians(rng.uniform(-10, 10))
    scale = rng.uniform(0.9, 1.1)
    c, s = math.cos(angle) * scale, math.sin(angle) * scale
    pose = clip[:, :165].reshape(len(clip), 33, 5)
    hands = clip[:, 165:].reshape(len(clip), 42, 3)
    for pts in (pose, hands):
        present = np.abs(pts[..., :3]).sum(-1) > 0
        x, y = pts[..., 0] - 0.5, pts[..., 1] - 0.5
        nx, ny = c * x - s * y + 0.5, s * x + c * y + 0.5
        pts[..., 0] = np.where(present, nx, 0.0)
        pts[..., 1] = np.where(present, ny, 0.0)
    return np.concatenate([pose.reshape(len(clip), -1), hands.reshape(len(clip), -1)], axis=1).astype(np.float32)


class Clips(Dataset):
    def __init__(self, rows, label_index, fixed_length, train, trim=False):
        from scripts.extract_landmarks import trim_still

        def load(r):
            clip = np.load(Path(r["root"]) / r["path"]).astype(np.float32)
            return trim_still(clip) if trim else clip
        self.items = [(load(r), label_index[r["label"]]) for r in rows]
        self.fixed_length, self.train = fixed_length, train
        self.rng = np.random.default_rng()

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        raw, y = self.items[i]
        if self.train:
            raw = augment_raw(raw, self.rng)
        x = normalize_sequence(raw)                       # same as the server, per whole clip
        L = self.fixed_length
        if len(x) > L:                                    # centre crop (random crop while training)
            start = self.rng.integers(0, len(x) - L + 1) if self.train else (len(x) - L) // 2
            x = x[start:start + L]
        n = len(x)
        padded = np.zeros((L, NORM_DIM), np.float32)
        padded[:n] = x
        return torch.from_numpy(padded), n, y


def collate(batch):
    x, n, y = zip(*batch)
    return torch.stack(x), torch.tensor(n), torch.tensor(y)


# ---------- training ----------

@torch.no_grad()
def evaluate(model, loader, device):
    model.eval()
    logits, labels = [], []
    for x, n, y in loader:
        logits.append(model(x.to(device), n.to(device)).cpu())
        labels.append(y)
    if not logits:
        return 0.0, None, None
    logits, labels = torch.cat(logits), torch.cat(labels)
    return (logits.argmax(1) == labels).float().mean().item(), logits, labels


def fit_temperature(logits, labels):
    """One number that makes the confidences honest on validation data (predictor.py divides logits by it)."""
    t = torch.ones(1, requires_grad=True)
    opt = torch.optim.LBFGS([t], lr=0.05, max_iter=200)
    loss_fn = nn.CrossEntropyLoss()

    def step():
        opt.zero_grad()
        loss = loss_fn(logits / t.clamp(min=0.05), labels)
        loss.backward()
        return loss
    opt.step(step)
    return float(t.clamp(min=0.05).item())


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("landmarks", type=Path, nargs="+",
                    help="one or more output folders of extract_landmarks.py (each has a manifest.csv)")
    ap.add_argument("--trim", action="store_true", help="cut still frames before/after each sign, like the live segmenter")
    ap.add_argument("--out", type=Path, default=Path("sign_model_new"))
    ap.add_argument("--epochs", type=int, default=150)
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--lr", type=float, default=3e-4)
    ap.add_argument("--val", type=float, default=0.2, help="fraction of each class kept for validation")
    ap.add_argument("--group", default=None,
                    help="regex with one group taken from the file name, e.g. '^(\\w+?)_' for 'ram_ka_01.mp4'; "
                         "clips of the same group are never split between train and validation")
    ap.add_argument("--patience", type=int, default=30, help="stop after this many epochs without improvement")
    ap.add_argument("--min-frames", type=int, default=8)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    random.seed(args.seed); np.random.seed(args.seed); torch.manual_seed(args.seed)
    base = yaml.safe_load(BASE_CONFIG.read_text(encoding="utf-8"))
    L = base["project"]["fixed_length"]
    # NVIDIA GPU, else Apple Silicon GPU (MacBook M1-M4), else CPU
    if torch.cuda.is_available():
        device = torch.device("cuda")
    elif getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        device = torch.device("mps")
    else:
        device = torch.device("cpu")

    rows = load_manifest(args.landmarks, args.min_frames)
    labels = sorted({r["label"] for r in rows})
    label_index = {name: i for i, name in enumerate(labels)}
    train_rows, val_rows = split(rows, args.val, args.group, args.seed)
    print(f"{len(labels)} classes, {len(train_rows)} train / {len(val_rows)} validation clips, device {device}")
    small = [l for l, c in Counter(r["label"] for r in rows).items() if c < 10]
    if small:
        print(f"Warning: fewer than 10 clips for {', '.join(small)}; these will be weak")

    train_dl = DataLoader(Clips(train_rows, label_index, L, True, args.trim), batch_size=args.batch,
                          shuffle=True, collate_fn=collate)
    val_dl = DataLoader(Clips(val_rows, label_index, L, False, args.trim), batch_size=64, collate_fn=collate)

    model = SignLanguageTransformer(input_dim=NORM_DIM, num_classes=len(labels), max_seq_len=L,
                                    **base["model"]).to(device)
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=0.05)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=args.lr, total_steps=args.epochs * max(1, len(train_dl)),
                                                pct_start=0.1)
    # Balance classes in the loss when some letters have more clips than others
    counts = Counter(label_index[r["label"]] for r in train_rows)
    weights = torch.tensor([1.0 / max(1, counts[i]) for i in range(len(labels))])
    loss_fn = nn.CrossEntropyLoss(weight=(weights / weights.mean()).to(device), label_smoothing=0.1)

    best, best_state, stale = -1.0, None, 0
    for epoch in range(1, args.epochs + 1):
        model.train()
        total, correct, seen = 0.0, 0, 0
        for x, n, y in train_dl:
            x, n, y = x.to(device), n.to(device), y.to(device)
            out = model(x, n)
            loss = loss_fn(out, y)
            opt.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            sched.step()
            total += loss.item() * len(y)
            correct += (out.argmax(1) == y).sum().item()
            seen += len(y)
        val_acc, _, _ = evaluate(model, val_dl, device)
        score = val_acc if val_rows else correct / seen
        print(f"epoch {epoch:3d}  loss {total / seen:.3f}  train {correct / seen:.3f}  val {val_acc:.3f}")
        if score > best:
            best, best_state, stale = score, copy.deepcopy(model.state_dict()), 0
        else:
            stale += 1
            if stale >= args.patience:
                print(f"No improvement for {args.patience} epochs, stopping")
                break

    model.load_state_dict(best_state)
    val_acc, logits, ys = evaluate(model, val_dl, device)
    temperature = fit_temperature(logits, ys) if logits is not None else 1.0

    # Save in the layout the server expects
    args.out.mkdir(parents=True, exist_ok=True)
    torch.save({k: v.cpu() for k, v in best_state.items()}, args.out / "best_model.pth")
    (args.out / "class_mapping.json").write_text(json.dumps(label_index, ensure_ascii=False, indent=4), encoding="utf-8")
    cfg = copy.deepcopy(base)
    cfg["project"]["num_classes"] = len(labels)
    cfg["project"]["feature_dim"] = NORM_DIM
    cfg["paths"]["checkpoint"] = "best_model.pth"
    cfg["calibration"] = {"temperature": round(temperature, 4)}
    (args.out / "config.yaml").write_text(yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False), encoding="utf-8")

    # Per-class accuracy and the most common confusions
    lines = [f"validation accuracy {val_acc:.3f}  (temperature {temperature:.3f})", ""]
    if logits is not None:
        pred = logits.argmax(1)
        for i, name in enumerate(labels):
            mask = ys == i
            if mask.any():
                acc = (pred[mask] == i).float().mean().item()
                wrong = Counter(labels[p] for p in pred[mask].tolist() if p != i).most_common(2)
                lines.append(f"{name:<16} {acc:.2f}  n={int(mask.sum())}" + (f"  confused with {wrong}" if wrong else ""))
    (args.out / "report.txt").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines))
    print(f"\nSaved to {args.out.resolve()}")


if __name__ == "__main__":
    main()
