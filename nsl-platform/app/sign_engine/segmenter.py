"""Cut the live landmark stream into one clip per sign (the dynamic window).

    idle -> signing   when raised hands start moving (enough moving frames among the last few)
    signing -> idle   after a short pause (word_pause_seconds), or when the clip reaches max_frames
    back-to-back signs with no pause are split where the hand speed dips (a "valley")
    a longer pause (sentence_pause_seconds) after at least one clip ends the sentence

Each clip comes back with the time of its first and last frame, so the sentence builder can tell
letters of one fingerspelled word (close together) from letters of two words (a gap between them).
Word order is kept: clips are returned in the order they were signed.

Frame-rate independence: the browser may deliver 8-15 frames per second while the training videos were ~30.
All frame counts in the config are meant at reference_fps (30) and are scaled to the measured frame rate, and
hand speed is measured per 1/30 s. So a sign is cut the same way at 10 fps as at 30 fps.
"""

import time
from collections import deque

import numpy as np

LEFT_HAND = slice(165, 228)
RIGHT_HAND = slice(228, 291)
WRIST_Y = (166, 229)         # y of landmark 0 in the left and right hand blocks
HIP_Y = (116, 121)           # pose landmarks 23 and 24
HIP_VISIBILITY = (118, 123)


class SignSegmenter:
    def __init__(self, config):
        rec, mot = config["recognition"], config["motion"]
        self.min_frames = rec["min_frames"]
        self.max_frames = rec["max_frames"]
        self.tail_frames = rec["tail_frames"]
        self.preroll_frames = rec["preroll_frames"]

        self.velocity_threshold = mot["velocity_threshold"]
        self.start_frames = mot["start_frames"]
        self.start_window = mot.get("start_window", 5)
        self.use_hip_line = mot.get("use_hip_line", False)
        self.smoothing = mot["smoothing"]
        self.require_raised = mot["require_raised_hands"]
        self.rest_line = mot["rest_line"]
        self.word_pause = mot["word_pause_seconds"]
        self.sentence_pause = mot.get("sentence_pause_seconds", 1.5)

        # Splitting a clip that holds two signs signed without a pause
        self.valley_speed = mot.get("valley_speed", 0.004)
        self.valley_frames = mot.get("valley_frames", 2)
        self.split_min_length = mot.get("split_min_length", 2 * self.min_frames + self.valley_frames)

        # Frame counts above are at this frame rate; they are scaled to the measured rate.
        self.reference_fps = float(mot.get("reference_fps", 30))
        self.fps = self.reference_fps

        self.discarded = 0
        self.split_count = 0
        self.reset()

    # Full reset, used at startup and when the user clears everything.
    def reset(self):
        self._clear_segment()
        self.prev = None
        self.prev_time = None
        self.fps = self.reference_fps
        self.speed = 0.0
        self.seen = [False, False]      # debug: hands detected in the last frame
        self.raised = [False, False]    # debug: hands counted as raised
        self.last_motion_time = time.monotonic()
        self.clips_in_sentence = 0      # clips returned since the last sentence end

    # Drop the segment in progress but keep motion tracking state.
    def _clear_segment(self):
        self.signing = False
        self.frames = []
        self.times = []
        self.speeds = []                # smoothed hand speed of each frame in the segment
        self.preroll = deque()          # (features, time, speed) before motion, trimmed to preroll_frames
        self.recent = deque()           # moving flags of the last few frames, trimmed to start_window
        self.last_motion_idx = 0

    def _n(self, frames_at_reference, minimum=1):
        """A frame count from the config (meant at reference_fps), at the current frame rate."""
        return max(minimum, int(round(frames_at_reference * self.fps / self.reference_fps)))

    def _track_rate(self, now):
        if self.prev_time is not None:
            dt = now - self.prev_time
            if 1 / 120 <= dt <= 0.5:                          # ignore stalls and duplicate timestamps
                self.fps = 0.9 * self.fps + 0.1 * (1.0 / dt)
        self.prev_time = now

    @property
    def length(self):
        return len(self.frames)

    # Seconds since any raised hand last moved.
    def idle_for(self, now):
        return now - self.last_motion_time

    # Frames collected so far, for a live preview.
    def current(self):
        return np.asarray(self.frames, dtype=np.float32)

    # Which hands are visible and above the resting line.
    def _raised_hands(self, f):
        hips_visible = f[HIP_VISIBILITY[0]] >= 0.5 and f[HIP_VISIBILITY[1]] >= 0.5
        use_hips = self.use_hip_line and hips_visible
        rest_y = (f[HIP_Y[0]] + f[HIP_Y[1]]) / 2 if use_hips else self.rest_line

        flags, seen = [], []
        for hand, wrist_y in ((LEFT_HAND, WRIST_Y[0]), (RIGHT_HAND, WRIST_Y[1])):
            present = bool(f[hand].any())
            seen.append(present)
            flags.append(present and (not self.require_raised or f[wrist_y] < rest_y))
        self.seen = seen
        return flags

    # Smoothed x/y speed of raised hands (movement per 1/reference_fps s); ignores hands that just appeared.
    def _speed(self, f, raised):
        raw = 0.0
        if self.prev is not None:
            for hand, is_raised in zip((LEFT_HAND, RIGHT_HAND), raised):
                if is_raised and self.prev[hand].any():
                    now_xy = f[hand].reshape(21, 3)[:, :2]
                    old_xy = self.prev[hand].reshape(21, 3)[:, :2]
                    raw = max(raw, float(np.abs(now_xy - old_xy).mean()))
        raw *= self.fps / self.reference_fps                    # per-frame movement -> per 1/30 s

        self.speed = self.smoothing * raw + (1 - self.smoothing) * self.speed
        return self.speed

    def update(self, features, now):
        """Feed one frame. Returns a list of finished clips (usually empty, sometimes one or two).

        Each clip is {"frames": (n, 291) float32, "t0": seconds, "t1": seconds}.
        """
        self._track_rate(now)
        raised = self._raised_hands(features)
        self.raised = raised
        moving = any(raised) and self._speed(features, raised) > self.velocity_threshold
        self.prev = features

        if moving:
            self.last_motion_time = now

        if not self.signing:
            self.preroll.append((features, now, self.speed))
            self.recent.append(moving)
            while len(self.preroll) > self._n(self.preroll_frames, 0):
                self.preroll.popleft()
            while len(self.recent) > self._n(self.start_window, 2):
                self.recent.popleft()
            # Start when enough of the last few frames were moving; one bad frame won't reset it.
            if sum(self.recent) >= self._n(self.start_frames):
                self.signing = True
                self.frames = [p[0] for p in self.preroll]
                self.times = [p[1] for p in self.preroll]
                self.speeds = [p[2] for p in self.preroll]
                self.last_motion_idx = len(self.frames) - 1
            return []

        self.frames.append(features)
        self.times.append(now)
        self.speeds.append(self.speed)
        if moving:
            self.last_motion_idx = len(self.frames) - 1

        paused = now - self.last_motion_time >= self.word_pause
        if paused or len(self.frames) >= self._n(self.max_frames):
            return self._finish()
        return []

    def sentence_ended(self, now):
        """True once, when the signer has been still for sentence_pause seconds after signing."""
        if self.clips_in_sentence and not self.signing and self.idle_for(now) >= self.sentence_pause:
            self.clips_in_sentence = 0
            return True
        return False

    # Trim trailing stillness, split back-to-back signs, drop clips that are too short.
    def _finish(self):
        end = min(len(self.frames), self.last_motion_idx + 1 + self._n(self.tail_frames, 0))
        segment = np.asarray(self.frames[:end], dtype=np.float32)
        times = self.times[:end]
        speeds = self.speeds[:end]
        self._clear_segment()

        clips = []
        for a, b in self._split_at_valleys(speeds):
            if b - a < self._n(self.min_frames, 3):
                self.discarded += 1
            else:
                clips.append({"frames": segment[a:b], "times": np.asarray(times[a:b], dtype=np.float64),
                              "t0": times[a], "t1": times[b - 1]})
        self.clips_in_sentence += len(clips)
        return clips

    # [(start, end)] pieces of a segment, cut where the speed dips for a few frames.
    def _split_at_valleys(self, speeds):
        n = len(speeds)
        if n < self._n(self.split_min_length):
            return [(0, n)]
        min_frames, valley_frames = self._n(self.min_frames, 3), self._n(self.valley_frames)

        slow = np.asarray(speeds) < self.valley_speed
        cuts, last, i = [], 0, 0
        while i < n:
            if not slow[i]:
                i += 1
                continue
            j = i
            while j < n and slow[j]:
                j += 1
            mid = (i + j) // 2
            # Both sides of the cut must be long enough to be a sign.
            if j - i >= valley_frames and mid - last >= min_frames and n - mid >= min_frames:
                cuts.append(mid)
                last = mid
            i = j

        self.split_count += len(cuts)
        edges = [0] + cuts + [n]
        return list(zip(edges[:-1], edges[1:]))


def accept_prediction(result, min_confidence, min_margin):
    """Accept a clip's prediction only if it is confident and clearly ahead of the runner-up."""
    if result is None:
        return None, "no prediction"

    top = result["top3"]
    confidence = top[0][1] / 100
    margin = confidence - top[1][1] / 100 if len(top) > 1 else confidence

    if confidence < min_confidence:
        return None, f"low confidence {confidence:.2f} ({top[0][0]})"
    if margin < min_margin:
        return None, f"ambiguous {top[0][0]}/{top[1][0]} margin {margin:.2f}"
    return top[0][0], f"{confidence:.2f}"
