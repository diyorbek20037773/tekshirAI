import { Outlet } from 'react-router-dom';
import { useState } from 'react';
import Sidebar from './Sidebar';
import { Menu } from 'lucide-react';

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-dvh overflow-hidden lg:p-3 lg:gap-3">
      {sidebarOpen && (
        <div className="fixed inset-0 bg-slate-900/25 z-[1200] lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <div className={`fixed inset-y-0 left-0 z-[1300] transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 ${
        sidebarOpen ? 'translate-x-0' : '-translate-x-full'
      }`}>
        <Sidebar onClose={() => setSidebarOpen(false)} />
      </div>

      <main className="flex-1 flex flex-col overflow-hidden min-w-0 lg:rounded-2xl lg:border lg:border-white/70 lg:shadow-[0_10px_30px_rgba(15,23,42,0.08)]">
        <div className="lg:hidden glass flex items-center gap-2 px-2 h-11 shrink-0 border-x-0 border-t-0 relative z-[1100]">
          <button type="button" onClick={() => setSidebarOpen(true)} className="icon-btn" aria-label="Menyuni ochish">
            <Menu size={18} />
          </button>
          <h1 className="text-sm font-semibold text-slate-900">TekshirAI</h1>
          <span className="text-[11px] text-slate-500 truncate">Xalq ta'limi vazirligi</span>
        </div>
        <Outlet />
      </main>
    </div>
  );
}
