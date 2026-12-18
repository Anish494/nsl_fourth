import { BrowserRouter, Route, Routes } from "react-router-dom";
import Home from "./pages/Home";
import Moderator from "./pages/Moderator";
import Viewer from "./pages/Viewer";
import PublicMeeting from "./pages/PublicMeeting";
import SignTest from "./pages/SignTest";

function Placeholder({ text }) {
  return (
    <main className="page">
      <p>{text}</p>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/meeting/:id/moderate" element={<Moderator />} />        
        <Route path="/meeting/:id" element={<Viewer />} />
        <Route path="/public/:id" element={<PublicMeeting />} />
        <Route path="/meeting/:id/sign-test" element={<SignTest />} />
      </Routes>
    </BrowserRouter>
  );
}