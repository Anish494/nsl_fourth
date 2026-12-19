# SanketSetu frontend

React + JavaScript (Vite) frontend for the SanketSetu sign language meeting platform. It implements all 16 screens from the UX Pilot design.

## Run

```bash
npm install
cp .env.example .env     # optional
npm run dev              # http://localhost:5173
npm run build            # production build in dist/
```

Demo sign-in: any email address with a password of at least 6 characters. Demo room to join: `SKT-4821`.

## Structure

```
public/         sanketsetu-logo.svg (your logo, unchanged) and sanketsetu-mark.svg (mark only, same artwork)
src/
  pages/        one file per screen (16)
  components/   layouts, transcript, sentence review, AI question panel, small UI kit
  hooks/        useSentenceReview (countdown, accept, edit, reject), useCamera
  context/      AuthContext, SettingsContext (countdown, speech, accessibility, privacy)
  services/     api.js (mock backend), signClient.js (recognition service), speech.js (TTS and dictation), data.js
```

## Product rules built in

- Sentences enter a private review. They are accepted when the countdown ends, unless the signer edits (this pauses the timer) or rejects. Countdown `0` means manual accept only.
- The signer's own countdown setting takes priority over the meeting's setting. The meeting's value is the default.
- The room code is shown only after the meeting has been created.
- Turning off transcript recording is explained in place: no transcript, no summary, no AI, nothing to publish.
- A public meeting is not readable by everyone while live. Publishing is a separate, confirmed action.
- Summaries are generated only after Generate Summary is clicked; the loading state appears only then.
- Published public meetings have a guest-accessible page with the AI panel.
- The confidence score option sits under Advanced settings.
- No invented statistics or team members on the About page, and no Schedule feature.

## Connecting the real services

1. **Sign recognition.** Set `VITE_SIGN_WS_URL` to the WebSocket of the recognition service. It sends JSON:
   `{"type":"sentence","text":"म पढ्छु","confidence":0.91}` and `{"type":"status","confidence":0.92,"handVisibility":0.78,"detected":["नमस्ते"]}`.
   Landmarks go back with `SignClient.sendLandmarks(data)`. Without the URL a demo recognizer produces sample sentences.
2. **Backend.** `services/api.js` and `context/AuthContext.jsx` are mock implementations. Keep the function names and return shapes and replace the bodies with HTTP or Supabase calls.
3. **AI.** `askAI` must return `{ answer, sources: [{ id, speaker, time, source, text }] }`; `generateSummary` returns text. The demo versions use keyword matching and simple rules.
4. **Live meeting transport.** The live room keeps messages in local state. Replace `add()` and the demo participants with realtime messages (WebSocket or Supabase Realtime) and a media layer for video.

## Known gaps

- No real-time sync between users yet, and no real video between participants.
- Browser speech features depend on the browser and installed voices (a Nepali voice may be missing).
- Interface language switching is not implemented (English only).
- Not tested against the real model or backend.
