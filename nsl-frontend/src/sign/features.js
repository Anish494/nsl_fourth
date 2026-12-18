export const RAW_DIM = 291;

// If the test shows left and right are swapped compared with Python, flip this to true.
const SWAP_HANDS = false;

const round = (v) => Math.round(v * 1e5) / 1e5;

function putPose(out, pose) {
  for (let i = 0; i < 33; i++) {
    const p = pose[i];
    const o = i * 5;
    out[o] = round(p.x);
    out[o + 1] = round(p.y);
    out[o + 2] = round(p.z);
    out[o + 3] = round(p.visibility ?? 0);
    // out[o + 4] is "presence": the model never uses it, so it stays 0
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

export function buildFeatures(results) {
  const out = new Array(RAW_DIM).fill(0);

  if (results.poseLandmarks) putPose(out, results.poseLandmarks);

  const left = SWAP_HANDS ? results.rightHandLandmarks : results.leftHandLandmarks;
  const right = SWAP_HANDS ? results.leftHandLandmarks : results.rightHandLandmarks;
  if (left) putHand(out, left, 165);
  if (right) putHand(out, right, 228);

  return out;
}