// Demo: tez kirish — bir bosishda (parol, ism, maktab so'ralmaydi). Hakaton/taqdimot uchun.
import { useState } from 'react'
import { GraduationCap, BookOpen, Users, Building2, Loader2, Zap } from 'lucide-react'
import { saveSession } from '../utils/session'

const ROLES = [
  { role: 'student', label: "O'quvchi", Icon: BookOpen, cls: 'bg-emerald-500' },
  { role: 'teacher', label: "O'qituvchi", Icon: GraduationCap, cls: 'bg-blue-500' },
  { role: 'parent', label: 'Ota-ona', Icon: Users, cls: 'bg-amber-500' },
  { role: 'director', label: 'Direktor', Icon: Building2, cls: 'bg-violet-500' },
]

export default function DemoLogin({ tone = 'light' }) {
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState('')

  const login = async (role) => {
    setBusy(role)
    setError('')
    const tg = window.Telegram?.WebApp?.initDataUnsafe?.user
    try {
      const res = await fetch('/api/demo/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role,
          telegram_id: tg?.id || null,
          name: tg ? [tg.first_name, tg.last_name].filter(Boolean).join(' ') : null,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.detail || 'Kirib bo\'lmadi')
      // oldingi rol qoldiqlarini tozalaymiz (laboratoriya sozlamalari va natijalar navbati qoladi)
      Object.keys(localStorage).filter(k => !k.startsWith('lab')).forEach(k => localStorage.removeItem(k))
      saveSession(data.user)
      window.location.replace(`/${data.user.role}`)
    } catch (e) {
      setError(e.message === 'Failed to fetch' ? "Server bilan aloqa yo'q. Internetni tekshiring." : e.message)
      setBusy(null)
    }
  }

  const dark = tone === 'dark'
  return (
    <div className={`rounded-2xl p-4 ${dark ? 'bg-white/10 border border-white/20' : 'bg-white border border-gray-200 shadow-sm'}`}>
      <div className="flex items-center gap-2">
        <Zap className={`w-4 h-4 ${dark ? 'text-yellow-300' : 'text-amber-500'}`} />
        <h2 className={`text-sm font-bold ${dark ? 'text-white' : 'text-gray-800'}`}>Demo: tez kirish</h2>
      </div>
      <p className={`text-xs mt-1 ${dark ? 'text-white/70' : 'text-gray-500'}`}>Ro'yxatdan o'tmasdan — bir bosishda kiring.</p>
      <div className="grid grid-cols-2 gap-2 mt-3">
        {ROLES.map(({ role, label, Icon, cls }) => (
          <button key={role} type="button" onClick={() => login(role)} disabled={!!busy}
            className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60 ${dark ? 'bg-white text-gray-800 hover:bg-gray-50' : 'bg-gray-50 text-gray-800 hover:bg-gray-100 border border-gray-200'}`}>
            <span className={`w-7 h-7 rounded-lg ${cls} flex items-center justify-center shrink-0`}>
              {busy === role ? <Loader2 className="w-4 h-4 text-white animate-spin" /> : <Icon className="w-4 h-4 text-white" />}
            </span>
            {label}
          </button>
        ))}
      </div>
      {error && <p className={`text-xs mt-2 ${dark ? 'text-red-200' : 'text-red-600'}`} role="alert">{error}</p>}
    </div>
  )
}
