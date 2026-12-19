import Icon, { Spinner } from './Icon.jsx';
import { useSettings } from '../context/SettingsContext.jsx';

const label = (w) => (w === 'I or Me' ? 'I' : w);

/*
  Camera and recognition states (page 21), shown in the left column of the live room.
  Priority: camera permission → recognition error → low-confidence word → forming a sentence → hands lost → tracking.

  Low confidence is word-level. Confident words go straight into the sentence being formed without asking.
  Only an uncertain word stops and asks; the sentence waits until the signer picks a word, types, or skips it.
*/
export default function RecognitionPanel({ camera, cameraOn, name, rec, overlayRef, onChoose, onSkip, onTypeInstead, onRetry }) {
  const real = rec.engine && rec.engine !== 'demo';
  const { settings } = useSettings();
  const camBlocked = cameraOn && ['prompt', 'denied', 'unsupported'].includes(camera.status);
  const errored = rec.connection === 'error' || rec.connection === 'closed';
  const starting = !camBlocked && !errored && (rec.engine === 'loading' || rec.connection === 'connecting' || (rec.engine === 'running' && !rec.connection));
  const state = camBlocked ? 'camera' : errored ? 'error' : starting ? 'starting' : rec.lowWord ? 'low' : rec.composing ? 'processing' : rec.state === 'handsLost' ? 'lost' : 'tracking';
  const pct = (v) => Math.round((v || 0) * 100);
  const handsText = rec.hands?.left && rec.hands?.right ? 'Both hands tracked' : rec.hands?.right || rec.hands?.left ? 'One hand tracked' : 'Looking for hands';

  const cardTone = state === 'lost' || state === 'low' ? 'state-warn' : state === 'error' ? 'state-bad' : '';

  return (
    <section className={`card ${cardTone}`} aria-labelledby="rec-title">
      <div className="row spread"><h2 id="rec-title" style={{ margin: 0 }}>Your camera</h2><span className={`badge ${cameraOn && camera.status === 'ready' ? 'teal' : ''}`}>{cameraOn && camera.status === 'ready' ? 'Live' : 'Off'}</span></div>

      <div className="cam-state" style={{ marginTop: '.6rem' }}>
        {cameraOn && camera.status === 'ready' && <video ref={camera.ref} autoPlay muted playsInline aria-label="Your camera preview" />}
        {cameraOn && camera.status === 'ready' && real && <canvas ref={overlayRef} className="lm-overlay" aria-hidden="true" />}
        {state === 'camera' && (
          <div style={{ position: 'relative' }}>
            <Icon name="videoOff" size={34} />
            <p style={{ fontWeight: 700, margin: '.4rem 0 .2rem' }}>{camera.status === 'denied' ? 'Camera access is blocked' : camera.status === 'unsupported' ? 'No camera available' : 'Camera access needed'}</p>
            <p className="small" style={{ margin: 0, opacity: .85 }}>SanketSetu reads your signs on this device. Video isn't recorded.</p>
          </div>
        )}
        {!cameraOn && <span style={{ position: 'relative' }}>Camera is off</span>}
        {cameraOn && camera.status === 'checking' && <span style={{ position: 'relative' }}><Spinner /> Starting camera…</span>}
        {cameraOn && camera.status === 'ready' && !real && state === 'tracking' && (<><span className="hand-box" style={{ left: '22%', top: '28%', width: '26%', height: '30%' }} aria-hidden="true" />{rec.hands?.left && <span className="hand-box" style={{ left: '54%', top: '32%', width: '20%', height: '28%' }} aria-hidden="true" />}</>)}
        {cameraOn && camera.status === 'ready' && !real && state === 'lost' && <span className="hand-box lost" style={{ left: '35%', top: '28%', width: '28%', height: '32%' }} aria-hidden="true" />}
        {cameraOn && camera.status === 'ready' && <span className="tag">{name} (you)</span>}
      </div>

      <div aria-live="polite">
        {state === 'camera' && camera.status !== 'unsupported' && (
          <div className="stack" style={{ marginTop: '.6rem', gap: '.4rem' }}>
            <button className="btn primary block" onClick={camera.request}>{camera.status === 'denied' ? 'Try again' : 'Allow camera'}</button>
            {camera.status === 'denied' && <p className="small muted" style={{ margin: 0 }}>Camera blocked? Open your browser's site settings (the icon next to the address), allow the camera for this site, then select Try again.</p>}
            <button className="link-btn small" style={{ alignSelf: 'center' }} onClick={onTypeInstead}>Take part by typing instead</button>
          </div>
        )}

        {state === 'starting' && (
          <p className="rec-status" style={{ fontWeight: 600 }}><Spinner size={16} /> {rec.engine === 'loading' ? 'Starting hand tracking…' : 'Connecting to the sign model…'}</p>
        )}

        {state === 'tracking' && (
          <>
            <p className="rec-status"><Icon name="checkCircle" size={16} /> {handsText}{rec.handVisibility ? ` · ${pct(rec.handVisibility)}%` : ''}</p>
            <p className="small muted" style={{ margin: 0 }}>{rec.connection === 'demo' ? 'Demo recognizer (no model connected). ' : ''}Listening for signs…{rec.engine === 'running' && rec.fps ? ` · ${rec.fps} frames/s` : ''}</p>
            {rec.engine === 'running' && rec.fps > 0 && rec.fps < 12 && <p className="notice warn small" style={{ marginTop: '.5rem' }}>Hand tracking is running slowly on this device ({rec.fps} frames/s), so signs may be missed. Close other tabs or apps if you can.</p>}
            {settings.showConfidence && rec.confidence > 0 && <p className="small muted" style={{ margin: '.2rem 0 0' }}>Model confidence {pct(rec.confidence)}% (an estimate, not a guarantee)</p>}
            {rec.handVisibility > 0 && rec.handVisibility < 0.8 && <p className="notice warn small" style={{ marginTop: '.5rem' }}>Tip: keep both hands in frame and improve the lighting on your face.</p>}
          </>
        )}

        {state === 'lost' && (
          <div style={{ marginTop: '.6rem' }}>
            <p className="rec-status" style={{ color: '#b54708', margin: 0 }}><Icon name="hand" size={16} /> We lost your hands</p>
            <p className="small" style={{ margin: '.2rem 0 0' }}>Move them back into the frame. Recognition is paused and resumes automatically.</p>
          </div>
        )}

        {state === 'low' && (
          <div className="rec-card warn" role="group" aria-label="Uncertain sign">
            <p className="row" style={{ gap: '.35rem', margin: 0, color: '#93370d', fontWeight: 700 }}><Icon name="alert" size={16} /> Not sure about this sign · {pct(rec.lowWord.confidence)}%</p>
            <p style={{ fontSize: '1.1rem', margin: '.3rem 0' }}>“{label(rec.lowWord.top3[0].label)}”</p>
            <p className="small" style={{ margin: '0 0 .3rem' }}>Pick the sign you made:</p>
            <div className="chips">
              {rec.lowWord.top3.map((t) => <button key={t.label} className="chip" onClick={() => onChoose(t.label)}>{label(t.label)}</button>)}
            </div>
            <div className="row" style={{ marginTop: '.5rem' }}>
              <button className="btn sm" onClick={onTypeInstead}><Icon name="keyboard" size={14} /> Type instead</button>
              <button className="btn ghost sm" onClick={onSkip}>Skip this sign</button>
            </div>
            <p className="small muted" style={{ margin: '.4rem 0 0' }}>The sentence waits until you choose.{rec.lowCount > 1 && ` ${rec.lowCount - 1} more uncertain sign${rec.lowCount > 2 ? 's' : ''} after this one.`}</p>
          </div>
        )}

        {state === 'processing' && (
          <div className="rec-card busy">
            <p className="row" style={{ gap: '.4rem', margin: 0, fontWeight: 600 }}><Spinner /> Forming a sentence…</p>
            <div className="skel" style={{ width: '70%' }} /><div className="skel" style={{ width: '50%' }} />
          </div>
        )}

        {state === 'error' && (
          <div className="stack" style={{ gap: '.5rem' }}>
            <div className="rec-card bad">
              <p className="row danger-text" style={{ gap: '.35rem', margin: 0, fontWeight: 700 }}><Icon name="alertCircle" size={16} /> Recognition stopped</p>
              <p className="small" style={{ margin: '.3rem 0 0' }}>{rec.reason || "The sign model isn't reachable."} You can retry, or keep taking part by typing.</p>
            </div>
            <div className="row"><button className="btn primary grow" onClick={onRetry}><Icon name="refresh" size={16} /> Retry</button><button className="btn grow" onClick={onTypeInstead}><Icon name="keyboard" size={16} /> Type</button></div>
          </div>
        )}

        {(state === 'processing' || state === 'tracking' || state === 'low') && rec.words?.length > 0 && (
          <p className="small" style={{ margin: '.5rem 0 0' }}>Signed so far: <strong>{rec.words.map(label).join(' · ')}</strong></p>
        )}
      </div>
    </section>
  );
}
