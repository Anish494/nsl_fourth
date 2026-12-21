import Icon, { Spinner } from './Icon.jsx';
import { useSettings } from '../context/SettingsContext.jsx';

const label = (w) => (w === 'I or Me' ? 'I' : w);

/*
  Camera and recognition states (page 21), shown in the left column of the live room.
  Priority: camera permission → recognition error → forming a sentence → hands lost → tracking.

  Signs are never confirmed one by one. Every clip goes into "Signed so far" in signing order; the signer
  checks the finished sentence once, in the sentence review.
  Fingerspelled letters are shown as letters; Join (्) joins the next letter to the previous one (स + त -> स्त)
  and Next word starts a new fingerspelled word without waiting for a pause.
*/
function SignedSoFar({ units, busy, onJoin, onSpace, onFinish, onClear }) {
  const lastIsLetter = units.at(-1)?.kind === 'letter';
  return (
    <div style={{ marginTop: '.5rem' }}>
      <p className="small" style={{ margin: 0 }}>
        Signed so far:{' '}
        {units.map((u, i) => {
          if (u.kind === 'join') return <strong key={u.id} aria-label="joined">्</strong>;
          if (u.kind === 'space') return <span key={u.id} aria-label="next word"> · </span>;
          const next = units[i + 1];
          const gap = u.kind === 'letter' && next?.kind === 'letter' ? '\u2009' : ' ';
          const text = u.kind === 'letter' ? (u.text || u.label) : (u.text ? `${u.text}` : label(u.label));
          return (
            <span key={u.id} lang="ne" style={{ fontWeight: 700 }}>
              {text}{gap}
            </span>
          );
        })}
      </p>
      <div className="row" style={{ gap: '.35rem', marginTop: '.4rem', flexWrap: 'wrap' }}>
        {lastIsLetter && <button type="button" className="btn sm" onClick={onJoin} title="Join the next letter to this one (halant)">Join ्</button>}
        {lastIsLetter && <button type="button" className="btn sm" onClick={onSpace}>Next word</button>}
        <button type="button" className="btn sm" disabled={busy} onClick={onFinish}>Finish sentence</button>
        <button type="button" className="btn ghost sm" disabled={busy} onClick={onClear}>Clear</button>
      </div>
    </div>
  );
}

export default function RecognitionPanel({ camera, cameraOn, name, rec, overlayRef, onTypeInstead, onRetry, onJoin, onSpace, onFinish, onClearSigns }) {
  const real = rec.engine && rec.engine !== 'demo';
  const { settings } = useSettings();
  const camBlocked = cameraOn && ['prompt', 'denied', 'unsupported'].includes(camera.status);
  const errored = rec.connection === 'error' || rec.connection === 'closed';
  const starting = !camBlocked && !errored && (rec.engine === 'loading' || rec.connection === 'connecting' || (rec.engine === 'running' && !rec.connection));
  const state = camBlocked ? 'camera' : errored ? 'error' : starting ? 'starting' : rec.composing ? 'processing' : rec.state === 'handsLost' ? 'lost' : 'tracking';
  const pct = (v) => Math.round((v || 0) * 100);
  const handsText = rec.hands?.left && rec.hands?.right ? 'Both hands tracked' : rec.hands?.right || rec.hands?.left ? 'One hand tracked' : 'Looking for hands';

  const cardTone = state === 'lost' ? 'state-warn' : state === 'error' ? 'state-bad' : '';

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

        {(state === 'processing' || state === 'tracking' || state === 'lost') && rec.units?.length > 0 && (
          <SignedSoFar units={rec.units} busy={rec.composing} onJoin={onJoin} onSpace={onSpace} onFinish={onFinish} onClear={onClearSigns} />
        )}
      </div>
    </section>
  );
}


