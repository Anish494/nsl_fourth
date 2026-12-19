import { Link } from 'react-router-dom';

// Logo files live in /public. To change the logo, replace these files (keep the names) or edit the paths here.
export const LOGO_SRC = '/sanketsetu-logo.svg'; // full logo with wordmark
export const MARK_SRC = '/sanketsetu-mark.svg'; // mark only, for small spaces

export const LogoMark = ({ size = 32 }) => <img src={MARK_SRC} width={size} height={size} alt="" />;

// onDark puts the full logo on a white card, since the wordmark is dark
export default function Logo({ to = '/', height = 40, onDark = false }) {
  return (
    <Link to={to} className={`logo${onDark ? ' on-dark' : ''}`} aria-label="SanketSetu home">
      <img src={LOGO_SRC} alt="" style={{ height, width: 'auto' }} />
    </Link>
  );
}
