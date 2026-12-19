import { useAuth } from '../context/AuthContext.jsx';
import { NotFoundView } from './ServerError.jsx';

export default function NotFound() {
  const { user } = useAuth();
  return <NotFoundView signedIn={!!user} />;
}
