import { Route, Routes } from 'react-router-dom';
import { AppLayout, PublicLayout, SharedLayout } from './components/Layouts.jsx';
import Landing from './pages/Landing.jsx';
import About from './pages/About.jsx';
import SignIn from './pages/SignIn.jsx';
import SignUp from './pages/SignUp.jsx';
import Dashboard from './pages/Dashboard.jsx';
import CreateMeeting from './pages/CreateMeeting.jsx';
import JoinMeeting from './pages/JoinMeeting.jsx';
import History from './pages/History.jsx';
import MeetingDetails from './pages/MeetingDetails.jsx';
import MeetingSettings from './pages/MeetingSettings.jsx';
import Participants from './pages/Participants.jsx';
import Notifications from './pages/Notifications.jsx';
import AIAssistant from './pages/AIAssistant.jsx';
import PublicMeetings from './pages/PublicMeetings.jsx';
import PublicMeetingDetails from './pages/PublicMeetingDetails.jsx';
import Profile from './pages/Profile.jsx';
import Settings from './pages/Settings.jsx';
import Help from './pages/Help.jsx';
import LiveRoom from './pages/LiveRoom.jsx';
import NotFound from './pages/NotFound.jsx';
import ServerError from './pages/ServerError.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/about" element={<About />} />
      </Route>
      <Route path="/signin" element={<SignIn />} />
      <Route path="/signup" element={<SignUp />} />
      {/* Pages that guests can open: layout depends on sign-in state */}
      <Route element={<SharedLayout />}>
        <Route path="/public" element={<PublicMeetings />} />
        <Route path="/public/:id" element={<PublicMeetingDetails />} />
        <Route path="/help" element={<Help />} />
        <Route path="/join" element={<JoinMeeting />} />
        <Route path="/error" element={<ServerError />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/meetings/new" element={<CreateMeeting />} />
        <Route path="/meetings/:id/settings" element={<MeetingSettings />} />
        <Route path="/meetings/:id/participants" element={<Participants />} />
        <Route path="/history" element={<History />} />
        <Route path="/history/:id" element={<MeetingDetails />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/assistant" element={<AIAssistant />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="/room/:code" element={<LiveRoom />} />
    </Routes>
  );
}
