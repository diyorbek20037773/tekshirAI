import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Menu, Shield } from 'lucide-react';
import Sidebar from './Sidebar';

interface Props {
  adminId: string;
  onLogout: () => void;
}

export default function Layout({ onLogout }: Props) {
  // Below 768px the sidebar becomes a drawer opened from the mobile header
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex h-screen bg-slate-50">
      <Sidebar onLogout={onLogout} open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <main className="flex-1 flex flex-col overflow-hidden min-w-0">
        <div className="md:hidden h-12 shrink-0 flex items-center gap-2 px-2 bg-slate-900 text-white">
          <button
            onClick={() => setDrawerOpen(true)}
            className="w-10 h-10 flex items-center justify-center rounded-lg hover:bg-slate-800"
            aria-label="Menyuni ochish"
          >
            <Menu size={22} />
          </button>
          <Shield className="w-4 h-4 text-blue-400" />
          <span className="text-sm font-semibold">TekshirAI</span>
        </div>
        <Outlet />
      </main>
    </div>
  );
}
