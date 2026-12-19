// Client for the sign recognition service.
// Real mode (VITE_SIGN_WS_URL set) expects JSON messages from the server:
//   { "type": "sentence", "text": "म पढ्छु", "confidence": 0.91 }
//   { "type": "status", "confidence": 0.92, "handVisibility": 0.78, "detected": ["नमस्ते"] }
// and sends  { "type": "landmarks", "data": [...] }  via sendLandmarks().
// Without a URL it runs a demo recognizer so the interface can be tried without the model.
const DEMO_SENTENCES = [
  { text: 'म पढ्छु', confidence: 0.93 },
  { text: 'तिमी खेल्छौ', confidence: 0.88 },
  { text: 'म किताब पढ्छु', confidence: 0.91 },
  { text: 'हामी खान्छौं', confidence: 0.62 },
  { text: 'ऊ जान्छ', confidence: 0.9 },
];
const DEMO_WORDS = ['नमस्ते', 'धन्यवाद', 'बैठक', 'पढ्नु', 'खेल्नु'];
const rand = (a, b) => a + Math.random() * (b - a);

export class SignClient {
  constructor({ url, onSentence, onStatus }) {
    Object.assign(this, { url, onSentence, onStatus, timers: [], ws: null, n: 0 });
  }

  start() {
    if (this.url) return this.connect();
    this.timers.push(setInterval(() => this.onStatus({ connection: 'demo', confidence: rand(0.82, 0.96), handVisibility: rand(0.6, 0.95), detected: DEMO_WORDS.slice(0, 3) }), 1500));
    const next = () => {
      this.timers.push(setTimeout(() => {
        this.onSentence({ ...DEMO_SENTENCES[this.n++ % DEMO_SENTENCES.length] });
        next();
      }, rand(9000, 14000)));
    };
    this.timers.push(setTimeout(() => { this.onSentence({ ...DEMO_SENTENCES[this.n++ % DEMO_SENTENCES.length] }); next(); }, 4000));
  }

  connect() {
    this.ws = new WebSocket(this.url);
    this.ws.onopen = () => this.onStatus({ connection: 'open' });
    this.ws.onclose = () => this.onStatus({ connection: 'closed' });
    this.ws.onerror = () => this.onStatus({ connection: 'error' });
    this.ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'sentence') this.onSentence({ text: msg.text, confidence: msg.confidence });
        if (msg.type === 'status') this.onStatus({ connection: 'open', ...msg });
      } catch { /* ignore malformed messages */ }
    };
  }

  sendLandmarks(data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'landmarks', data }));
  }

  stop() {
    this.timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    this.timers = [];
    if (this.ws) this.ws.close();
  }
}
