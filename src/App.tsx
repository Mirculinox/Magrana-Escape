import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import HomePage from './pages/HomePage';
import EscapePlayer from './pages/EscapePlayer';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/demo" element={<EscapePlayer isDemo={true} />} />
          <Route path="/play/:pin" element={<EscapePlayer isDemo={false} />} />
          <Route path="/join/:pin" element={<EscapePlayer isDemo={false} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
