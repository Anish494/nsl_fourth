import { BrowserRouter, Route, Routes } from "react-router-dom";
import Home from "./pages/Home";
import Moderator from "./pages/Moderator";
import Viewer from "./pages/Viewer";
import PublicMeeting from "./pages/PublicMeeting";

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
      </Routes>
    </BrowserRouter>
  );
}