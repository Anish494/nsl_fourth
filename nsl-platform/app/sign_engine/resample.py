"""Bring a live clip to the frame rate the model was trained on.

The training videos were ~30 frames per second; the browser often delivers 8-15. The model reads a clip
frame by frame (and the features include per-frame wrist velocity), so a 1-second sign must have about as many
frames live as in training. Each clip is resampled by its real timestamps:
  - a value is interpolated between the two nearest frames when that part (pose / left hand / right hand)
    was detected in both; otherwise the nearest frame is used, so a missing hand stays missing (zeros)
    and is never blended with a real one.
"""

import numpy as np

PARTS = (slice(0, 165), slice(165, 228), slice(228, 291))


def resample_clip(frames, times, fps, tolerance=0.15):
    """frames (n, 291), times (n,) seconds -> frames at `fps`. Unchanged when already within `tolerance`."""
    frames = np.asarray(frames, dtype=np.float32)
    times = np.asarray(times, dtype=np.float64)
    n = len(frames)
    if n < 2 or len(times) != n:
        return frames
    duration = float(times[-1] - times[0])
    if duration <= 0:
        return frames
    measured = (n - 1) / duration
    if abs(measured - fps) / fps <= tolerance:
        return frames

    count = max(2, int(round(duration * fps)) + 1)
    target = np.linspace(times[0], times[-1], count)
    right = np.clip(np.searchsorted(times, target, side="left"), 1, n - 1)
    left = right - 1
    span = np.maximum(times[right] - times[left], 1e-9)
    w = ((target - times[left]) / span).astype(np.float32)[:, None]
    nearest = np.where(w[:, 0] < 0.5, left, right)

    out = frames[nearest].copy()
    for part in PARTS:
        a, b = frames[left, part], frames[right, part]
        both = a.any(axis=1) & b.any(axis=1)
        out[both, part] = a[both] * (1 - w[both]) + b[both] * w[both]
    return out
