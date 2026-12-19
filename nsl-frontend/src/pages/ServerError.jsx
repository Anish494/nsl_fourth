import { Link } from 'react-router-dom';

export function ServerErrorView({ onReload }) {
  return (
    <main className="center sys-page" id="main">
      <p className="sys-code danger-text" aria-hidden="true">500</p>
      <h1>Something went wrong on our side</h1>
      <p className="muted">Your meetings are safe. Please try again.</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn primary" onClick={onReload}>Reload</button>
        <a className="btn" href="/help">Contact support</a>
      </div>
    </main>
  );
}

// Route version, useful when the API reports a server error
export default function ServerError() {
  return <ServerErrorView onReload={() => window.location.reload()} />;
}

export function NotFoundView({ signedIn }) {
  return (
    <main className="center sys-page" id="main">
      <img src="/sanketsetu-mark.svg" width="64" height="64" alt="" style={{ margin: '0 auto' }} />
      <p className="sys-code" aria-hidden="true">404</p>
      <h1>This bridge leads nowhere</h1>
      <p lang="ne" style={{ fontWeight: 600, margin: 0 }}>पृष्ठ फेला परेन</p>
      <p className="muted">The page or meeting may have moved, ended or become private.</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <Link className="btn primary" to={signedIn ? '/dashboard' : '/'}>{signedIn ? 'Go to dashboard' : 'Go to home'}</Link>
        <Link className="btn" to="/public">Public meetings</Link>
      </div>
    </main>
  );
}
