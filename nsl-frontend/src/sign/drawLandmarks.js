// Browser version of LandmarkVisualizer.draw(): pose and both hands, no face mesh.
// Connections are MediaPipe's POSE_CONNECTIONS and HAND_CONNECTIONS; colours and sizes follow drawing_utils
// defaults (light grey lines, red points, thickness 2, radius 2), and points with visibility < 0.5 are skipped.

export const POSE_CONNECTIONS = [[0, 1], [0, 4], [1, 2], [2, 3], [3, 7], [4, 5], [5, 6], [6, 8], [9, 10], [11, 12], [11, 13], [11, 23], [12, 14], [12, 24], [13, 15], [14, 16], [15, 17], [15, 19], [15, 21], [16, 18], [16, 20], [16, 22], [17, 19], [18, 20], [23, 24], [23, 25], [24, 26], [25, 27], [26, 28], [27, 29], [27, 31], [28, 30], [28, 32], [29, 31], [30, 32]];
export const HAND_CONNECTIONS = [[0, 1], [0, 17], [1, 2], [1, 5], [2, 3], [3, 4], [5, 6], [5, 9], [6, 7], [7, 8], [9, 10], [9, 13], [10, 11], [11, 12], [13, 14], [13, 17], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20]];

const LINE = 'rgb(224, 224, 224)';
const POINT = 'rgb(255, 0, 0)';
const visible = (p) => p && (p.visibility === undefined || p.visibility >= 0.5);

function drawSet(ctx, points, connections, w, h) {
  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [a, b] of connections) {
    const p = points[a]; const q = points[b];
    if (!visible(p) || !visible(q)) continue;
    ctx.moveTo(p.x * w, p.y * h);
    ctx.lineTo(q.x * w, q.y * h);
  }
  ctx.stroke();
  ctx.fillStyle = POINT;
  for (const p of points) {
    if (!visible(p)) continue;
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Draws on a canvas laid over the video; the canvas takes the video's real resolution
export function drawLandmarks(canvas, video, { poseLandmarks, leftHandLandmarks, rightHandLandmarks }) {
  if (!canvas || !video) return;
  const w = video.videoWidth || 640;
  const h = video.videoHeight || 480;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  if (poseLandmarks) drawSet(ctx, poseLandmarks, POSE_CONNECTIONS, w, h);
  if (leftHandLandmarks) drawSet(ctx, leftHandLandmarks, HAND_CONNECTIONS, w, h);
  if (rightHandLandmarks) drawSet(ctx, rightHandLandmarks, HAND_CONNECTIONS, w, h);
}

export function clearLandmarks(canvas) {
  canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
}
