import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import HomePage from './pages/HomePage';
import EscapePlayer from './pages/EscapePlayer';
import MinigamesPlayground from './pages/MinigamesPlayground';
import TeacherDashboard from './pages/TeacherDashboard';
import RoomEditor from './pages/RoomEditor';
import LiveControlRoom from './pages/LiveControlRoom';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/teacher" element={<TeacherDashboard />} />
          <Route path="/editor/:roomId" element={<RoomEditor />} />
          <Route path="/session/:sessionId" element={<LiveControlRoom />} />
          <Route path="/preview/:roomId" element={<EscapePlayer isDemo={false} />} />
          <Route path="/demo" element={<EscapePlayer isDemo={true} />} />
          <Route path="/minigames" element={<MinigamesPlayground />} />
          <Route path="/play/:pin" element={<EscapePlayer isDemo={false} />} />
          <Route path="/join/:pin" element={<EscapePlayer isDemo={false} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
