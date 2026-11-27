import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import Layout from './components/layout/Layout';
import DashboardPage from './pages/DashboardPage';
import FoydalanuvchilarPage from './pages/FoydalanuvchilarPage';
import TekshiruvlarPage from './pages/TekshiruvlarPage';
import DirektorlarPage from './pages/DirektorlarPage';
import ProfilPage from './pages/ProfilPage';
import LoginPage from './pages/LoginPage';
import MaktabYuklashPage from './pages/MaktabYuklashPage';

// The panel is served under /admin (vite `base: '/admin/'`, backend /admin/* catch-all).
// Without a basename, a refresh on /admin/... falls through to `*` and redirects to the main site.
const ROUTER_BASENAME = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

export default function App() {
  const [adminToken, setAdminToken] = useState<string | null>(
    localStorage.getItem('adminToken')
  );

  // Eski tokenni tekshirish — backend X-Admin-Token header kutadi
  useEffect(() => {
    if (!adminToken) return;
    fetch('/api/admin/stats', {
      headers: { 'X-Admin-Token': adminToken },
    }).then(res => {
      if (res.status === 401 || res.status === 403 || res.status === 422) {
        localStorage.removeItem('adminToken');
        setAdminToken(null);
      }
    }).catch(() => {});
  }, [adminToken]);

  const handleLogin = (token: string) => {
    localStorage.setItem('adminToken', token);
    setAdminToken(token);
  };

  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    setAdminToken(null);
  };

  if (!adminToken) {
    return (
      <BrowserRouter basename={ROUTER_BASENAME}>
        <LoginPage onLogin={handleLogin} />
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter basename={ROUTER_BASENAME}>
      <Routes>
        <Route element={<Layout adminId={adminToken} onLogout={handleLogout} />}>
          <Route index element={<DashboardPage adminId={adminToken} />} />
          <Route path="maktab-yuklash" element={<MaktabYuklashPage adminId={adminToken} />} />
          <Route path="foydalanuvchilar" element={<FoydalanuvchilarPage adminId={adminToken} />} />
          <Route path="tekshiruvlar" element={<TekshiruvlarPage adminId={adminToken} />} />
          <Route path="direktorlar" element={<DirektorlarPage adminId={adminToken} />} />
          <Route path="profil" element={<ProfilPage adminId={adminToken} onLogout={handleLogout} />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
