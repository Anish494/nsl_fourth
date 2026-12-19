// Client for the sign recognition service.
//
// Events passed to onEvent(evt):
//   { type: 'connection', connection: 'open' | 'closed' | 'error' | 'demo' }
//   { type: 'state', state: 'tracking' | 'handsLost', confidence, handVisibility, hands: { left, right } }
//   { type: 'word', word, confidence, top3: [{ label, conf }], accepted }   // one recognised sign
//   { type: 'sentence', text, confidence }                                // only from older servers that compose themselves
//
// Real mode understands the FastAPI sign socket (/ws/meetings/{id}/sign):
//   server → { "type": "ready" } and { "type": "prediction", "top3": [{ "label", "conf" }], "accepted", "word" }
//   client → { "t": ms, "f": [291 landmark values] } via sendLandmarks(t, features), or { "type": "reset" }
// Without a URL it runs a scripted demo using labels from the trained model (class_mapping.json).

const DEMO_PHRASES = [
  [['Namaste', 0.95]],
  [['I or Me', 0.93], ['Tomorrow', 0.88], ['Hospital', 0.9], ['Go', 0.91]],
  [['Where', 0.92], ['Doctor', 0.86]],
  [['We', 0.9], ['Monday', 0.54, ['Sunday', 0.31], ['Friday', 0.09]], ['Read', 0.87]],
  [['You', 0.94], ['Come', 0.89], ['Sunday', 0.9]],
];
const rand = (a, b) => a + Math.random() * (b - a);

// Close codes sent by the FastAPI sign socket
const CLOSE_REASONS = {
  4401: 'The moderator PIN for this meeting is wrong or missing.',
  4404: 'The recognition service has no meeting with this id.',
  4409: 'This meeting has ended, so recognition is closed.',
};

// VITE_SIGN_WS_URL may contain {meeting} and {pin}, e.g. ws://127.0.0.1:8000/ws/meetings/{meeting}/sign?pin={pin}
// When signed in, the session token is added too (&token=...), so a participant without the PIN can still sign
export function signSocketUrl(template, { meeting, pin, token }) {
  if (!template) return '';
  const url = template.replaceAll('{meeting}', encodeURIComponent(meeting ?? '')).replaceAll('{pin}', encodeURIComponent(pin ?? ''));
  return token ? `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}` : url;
}

export class SignClient {
  constructor({ url, onEvent }) {
    this.url = url;
    this.onEvent = onEvent;
    this.timers = [];
    this.ws = null;
    this.phrase = 0;
    this.handsLost = false;
    this.stopped = false;
  }

  start() {
    this.stopped = false;
    if (this.url) return this.connect();
    this.onEvent({ type: 'connection', connection: 'demo' });
    this.timers.push(setInterval(() => {
      if (this.handsLost) return;
      this.onEvent({ type: 'state', state: 'tracking', confidence: rand(0.86, 0.97), handVisibility: rand(0.8, 0.98), hands: { left: Math.random() > 0.2, right: true } });
    }, 1000));
    this.schedulePhrase(3500);
    return undefined;
  }

  later(fn, ms) { this.timers.push(setTimeout(() => { if (!this.stopped) fn(); }, ms)); }

  schedulePhrase(delay) {
    this.later(() => {
      const words = DEMO_PHRASES[this.phrase % DEMO_PHRASES.length];
      words.forEach(([word, conf, ...alts], i) => this.later(() => {
        const top3 = [{ label: word, conf }, ...alts.map(([label, c]) => ({ label, conf: c }))];
        while (top3.length < 3) top3.push({ label: ['Today', 'Time', 'Help'][top3.length], conf: +(Math.max(0, 1 - conf) / 3).toFixed(2) });
        this.onEvent({ type: 'word', word, confidence: conf, top3, accepted: conf >= 0.6 });
      }, i * 1300));
      const done = words.length * 1300;
      // After the second phrase, simulate the signer's hands leaving the frame for a moment
      if (this.phrase % DEMO_PHRASES.length === 1) {
        this.later(() => { this.handsLost = true; this.onEvent({ type: 'state', state: 'handsLost', confidence: 0, handVisibility: 0.1, hands: { left: false, right: false } }); }, done + 3500);
        this.later(() => { this.handsLost = false; this.onEvent({ type: 'state', state: 'tracking', confidence: 0.9, handVisibility: 0.9, hands: { left: true, right: true } }); }, done + 7000);
      }
      this.phrase += 1;
      this.schedulePhrase(done + rand(9000, 12000));
    }, delay);
  }

  connect() {
    this.ready = false;
    try { this.ws = new WebSocket(this.url); } catch { this.onEvent({ type: 'connection', connection: 'error' }); return; }
    this.ws.onopen = () => this.onEvent({ type: 'connection', connection: 'connecting' });
    this.ws.onclose = (e) => { if (!this.stopped) this.onEvent({ type: 'connection', connection: 'closed', code: e.code, reason: CLOSE_REASONS[e.code] || '' }); };
    this.ws.onerror = () => this.onEvent({ type: 'connection', connection: 'error' });
    this.ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === 'ready') { this.ready = true; this.onEvent({ type: 'connection', connection: 'open' }); }
      else if (msg.type === 'prediction') {
        const top3 = (msg.top3 || []).map((t) => ({ label: t.label, conf: t.conf }));
        this.onEvent({ type: 'word', word: msg.word || top3[0]?.label, confidence: top3[0]?.conf ?? 0, top3, accepted: !!msg.accepted });
      } else if (msg.type === 'status') this.onEvent({ type: 'state', state: msg.handVisibility > 0.2 ? 'tracking' : 'handsLost', ...msg });
      else if (msg.type === 'sentence') this.onEvent({ type: 'sentence', text: msg.text, confidence: msg.confidence });
    };
  }

  sendLandmarks(t, features) {
    // The server only accepts frames after it has said "ready"
    if (this.ready && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t, f: features }));
  }

  reset() { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'reset' })); }

  stop() {
    this.stopped = true;
    this.timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    this.timers = [];
    if (this.ws) this.ws.close();
  }
}
