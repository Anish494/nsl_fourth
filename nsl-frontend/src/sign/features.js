// Raw landmark layout, identical to LandmarkExtractor.extract() in nsl-platform/app/sign_engine/extractor.py
// and to extract_landmark_sequence() used for training:
//   [0, 165)    pose: 33 landmarks × (x, y, z, visibility, presence)
//   [165, 228)  left hand: 21 × (x, y, z)
//   [228, 291)  right hand: 21 × (x, y, z)
// A missing pose or hand is zero-filled, so every frame has exactly 291 values. The face mesh is never used.
//
// The 199 model features are NOT made here. normalize_sequence() in sign_engine/features.py turns a whole
// clip of these raw frames into (frames, 199): it anchors on the median shoulder centre and width across the
// clip, so it needs the complete segment. The server segments the stream, normalises, then centre-crops or
// pads to fixed_length = 100 before the Transformer.

export const RAW_DIM = 291;
export const POSE_DIM = 33 * 5;
export const HAND_DIM = 21 * 3;

// Holistic labels hands from the person's point of view in both Python and JS. The camera frame is passed
// unmirrored (the preview is only mirrored with CSS), exactly like cv2 frames in Python.
// If a live test shows left and right swapped compared with Python, flip this to true.
const SWAP_HANDS = false;

// 7 decimals = float32 precision for values in [0, 1], so the server receives what Python's np.float32 would hold
// (rounding coarser than this is magnified by normalize_sequence's divide-by-shoulder-width and DELTA_GAIN)
const round = (v) => Math.round(v * 1e7) / 1e7;

function putPose(out, pose) {
  for (let i = 0; i < 33; i++) {
    const p = pose[i];
    if (!p) continue;
    const o = i * 5;
    out[o] = round(p.x);
    out[o + 1] = round(p.y);
    out[o + 2] = round(p.z);
    out[o + 3] = round(p.visibility ?? 0); // lm.visibility
    out[o + 4] = round(p.presence ?? 0);   // lm.presence (0 when the JS build doesn't report it; normalisation never reads it)
  }
}

function putHand(out, hand, start) {
  for (let i = 0; i < 21; i++) {
    const o = start + i * 3;
    out[o] = round(hand[i].x);
    out[o + 1] = round(hand[i].y);
    out[o + 2] = round(hand[i].z);
  }
}

// results: { poseLandmarks, leftHandLandmarks, rightHandLandmarks } from MediaPipe Holistic (face mesh not needed)
export function buildFeatures(results) {
  const out = new Array(RAW_DIM).fill(0);
  if (results.poseLandmarks) putPose(out, results.poseLandmarks);
  const left = SWAP_HANDS ? results.rightHandLandmarks : results.leftHandLandmarks;
  const right = SWAP_HANDS ? results.leftHandLandmarks : results.rightHandLandmarks;
  if (left) putHand(out, left, POSE_DIM);
  if (right) putHand(out, right, POSE_DIM + HAND_DIM);
  return out;
}
