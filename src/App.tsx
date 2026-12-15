import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';

const HomePage = lazy(() => import('./pages/HomePage'));
const EscapePlayer = lazy(() => import('./pages/EscapePlayer'));
const MinigamesPlayground = lazy(() => import('./pages/MinigamesPlayground'));
const TeacherDashboard = lazy(() => import('./pages/TeacherDashboard'));
const RoomEditor = lazy(() => import('./pages/RoomEditor'));
const LiveControlRoom = lazy(() => import('./pages/LiveControlRoom'));

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950">
      <div className="w-10 h-10 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin" />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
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
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
