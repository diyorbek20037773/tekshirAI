import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Users, GraduationCap, BookOpen, TrendingUp, BarChart3, LogOut, RefreshCw } from 'lucide-react'
import { browserLogout, isBrowserMode } from '../../utils/session'
import { displaySubject } from '../../components/subject'
import RatingModal from '../../components/RatingModal'
import PullToRefresh from '../../components/PullToRefresh'

export default function DirectorDashboard() {
  const navigate = useNavigate()
  const telegramId = localStorage.getItem('telegramId')
  const directorName = localStorage.getItem('directorName') || 'Direktor'
  const directorMaktab = localStorage.getItem('directorMaktab') || ''

  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [submissions, setSubmissions] = useState([])
  const [pendingApproval, setPendingApproval] = useState(false)

  const fetchData = async () => {
    setLoading(true)
    try {
      // Avval profil tekshirish — tasdiqlangan yoki yo'q
      const meRes = await fetch(`/api/users/me?telegram_id=${telegramId}&role=director`)
      if (meRes.ok) {
        const me = await meRes.json()
        if (!me.is_approved) {
          setPendingApproval(true)
          setLoading(false)
          return
        }
      }

      const [statsRes, subsRes] = await Promise.all([
        fetch(`/api/director/stats?telegram_id=${telegramId}`),
        fetch(`/api/director/submissions?telegram_id=${telegramId}&limit=10`),
      ])
      if (statsRes.ok) setStats(await statsRes.json())
      if (subsRes.ok) setSubmissions(await subsRes.json())
    } catch (err) {
      console.error(err)
    }
    setLoading(false)
  }

  useEffect(() => { fetchData() }, [])

  // Orqaga — rol menyusiga qaytish (faqat Telegram Mini App ichida).
  // Brauzerda history'ni o'g'irlamaymiz: Back tugmasi odatdagidek ishlaydi.
  useEffect(() => {
    if (isBrowserMode()) return
    window.history.pushState(null, '', window.location.href)
    const handlePopState = () => {
      sessionStorage.setItem('showRoleMenu', 'true')
      window.location.href = '/'
    }
    window.addEventListener('popstate', handlePopState)
    const tg = window.Telegram?.WebApp
    if (tg?.BackButton) {
      tg.BackButton.show()
      tg.BackButton.onClick(handlePopState)
    }
    return () => {
      window.removeEventListener('popstate', handlePopState)
      if (tg?.BackButton) { tg.BackButton.offClick(handlePopState); tg.BackButton.hide() }
    }
  }, [])

  const [showExitRating, setShowExitRating] = useState(false)
  const doExit = () => {
    sessionStorage.setItem('showRoleMenu', 'true')
    window.location.href = '/'
  }
  const logout = () => {
    if (browserLogout()) return
    setShowExitRating(true)
  }

  if (loading) return (
    <div className="min-h-screen app-bg flex items-center justify-center">
      <div className="animate-spin rounded-full h-10 w-10 border-4 border-purple-200 border-t-purple-500" />
    </div>
  )

  if (pendingApproval) return (
    <div className="min-h-screen app-bg flex items-center justify-center p-4">
      <div className="max-w-sm text-center">
        <div className="w-20 h-20 bg-yellow-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <span className="text-4xl">⏳</span>
        </div>
        <h1 className="text-xl font-bold text-gray-800 mb-2">Tasdiqlash kutilmoqda</h1>
        <p className="text-sm text-gray-500 mb-4">
          Sizning direktor so'rovingiz admin tomonidan ko'rib chiqilmoqda.
          Tasdiqlangandan so'ng dashboard ochiladi.
        </p>
        <p className="text-xs text-gray-400">Maktab: {directorMaktab}</p>
        <button onClick={() => { fetchData() }}
          className="mt-4 px-4 min-h-[44px] bg-purple-100 text-purple-700 rounded-lg text-sm font-medium hover:bg-purple-200 transition">
          Qayta tekshirish
        </button>
        <button onClick={logout}
          className="mt-2 block w-full min-h-[44px] text-sm text-gray-500 hover:text-gray-900">
          Chiqish
        </button>
      </div>
    </div>
  )

  return (
    <PullToRefresh>
    <div className="min-h-screen app-bg">
      {/* Header */}
      <div className="glass-nav sticky top-0 z-20 px-4 py-3 border-t-4 border-t-purple-500">
        <div className="max-w-3xl mx-auto flex justify-between items-center gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-gray-900 truncate">{directorName}</h1>
            <p className="text-purple-600 text-xs truncate">{directorMaktab}</p>
          </div>
          <div className="flex gap-1">
            <button onClick={fetchData} className="icon-btn" aria-label="Yangilash">
              <RefreshCw className="w-5 h-5" />
            </button>
            <button onClick={logout} className="icon-btn" aria-label="Chiqish">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto p-4 space-y-4">
        {/* KPI cards */}
        {stats && (
          <div className="grid grid-cols-3 gap-2">
            {[
              { Icon: GraduationCap, value: stats.teachers_count, label: "O'qituvchi" },
              { Icon: BookOpen, value: stats.students_count, label: "O'quvchi" },
              { Icon: Users, value: stats.parents_count, label: 'Ota-ona' },
            ].map(({ Icon, value, label }) => (
              <div key={label} className="glass-card rounded-2xl p-3 text-center">
                <Icon className="w-5 h-5 mx-auto mb-1 text-purple-500" />
                <p className="text-2xl font-bold text-purple-700 tabular-nums">{value}</p>
                <p className="text-[11px] text-gray-500">{label}</p>
              </div>
            ))}
          </div>
        )}
        {/* Umumiy statistika */}
        {stats && (
          <div className="glass-card rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-purple-500" /> Umumiy ko'rsatkichlar
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-purple-50 rounded-xl p-3">
                <p className="text-xs text-gray-500">Jami tekshiruvlar</p>
                <p className="text-lg font-bold text-purple-700 tabular-nums">{stats.total_submissions}</p>
              </div>
              <div className="bg-green-50 rounded-xl p-3">
                <p className="text-xs text-gray-500">Bugungi tekshiruvlar</p>
                <p className="text-lg font-bold text-green-700 tabular-nums">{stats.today_submissions}</p>
              </div>
              <div className="bg-blue-50 rounded-xl p-3 col-span-2">
                <p className="text-xs text-gray-500">O'rtacha ball</p>
                <div className="flex items-center gap-2">
                  <p className="text-lg font-bold text-blue-700 tabular-nums">{stats.avg_score}%</p>
                  <div className="flex-1 bg-blue-200 rounded-full h-2">
                    <div className="bg-blue-500 h-2 rounded-full" style={{ width: `${stats.avg_score}%` }} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Fan bo'yicha statistika */}
        {stats?.fan_stats?.length > 0 && (
          <div className="glass-card rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-purple-500" /> Fan bo'yicha tahlil
            </h2>
            <div className="space-y-2">
              {stats.fan_stats.map((f, i) => (
                <div key={i} className="flex items-center gap-3">
                  <span className="text-xs text-gray-600 w-24 shrink-0">{f.fan}</span>
                  <div className="flex-1 bg-gray-100 rounded-full h-3">
                    <div
                      className={`h-3 rounded-full ${f.ortacha_ball >= 70 ? 'bg-green-400' : f.ortacha_ball >= 50 ? 'bg-yellow-400' : 'bg-red-400'}`}
                      style={{ width: `${Math.min(f.ortacha_ball, 100)}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-gray-700 w-12 text-right">{f.ortacha_ball}%</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Sinf taqsimoti */}
        {stats?.sinf_stats?.length > 0 && (
          <div className="glass-card rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-gray-800 mb-3">Sinf bo'yicha o'quvchilar</h2>
            <div className="flex flex-wrap gap-2">
              {stats.sinf_stats.map((s, i) => (
                <div key={i} className="bg-purple-50 rounded-lg px-3 py-2 text-center min-w-[64px]">
                  <p className="text-xs text-gray-500">{s.sinf}-sinf</p>
                  <p className="text-sm font-bold text-purple-700 tabular-nums">{s.soni}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Oxirgi tekshiruvlar */}
        {submissions.length > 0 && (
          <div className="glass-card rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-gray-800 mb-3">Oxirgi tekshiruvlar</h2>
            <div className="space-y-2">
              {submissions.map((s, i) => (
                <div key={i} className="flex items-center justify-between py-2 border-b border-gray-200/60 last:border-0">
                  <div>
                    <p className="text-sm font-medium text-gray-800">{s.student_name}</p>
                    <p className="text-[10px] text-gray-400">{[displaySubject(s.subject), s.student_grade ? `${s.student_grade}-sinf` : null].filter(Boolean).join(' | ')}</p>
                  </div>
                  <div className={`px-2 py-1 rounded-lg text-xs font-bold ${
                    s.score >= 80 ? 'bg-green-100 text-green-700' :
                    s.score >= 50 ? 'bg-yellow-100 text-yellow-700' :
                    'bg-red-100 text-red-700'
                  }`}>
                    {s.score}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Bo'sh holat */}
        {stats && stats.students_count === 0 && (
          <div className="glass-card rounded-2xl p-8 text-center">
            <p className="text-4xl mb-3">🏫</p>
            <p className="text-sm text-gray-600">Hali hech kim ro'yxatdan o'tmagan</p>
            <p className="text-xs text-gray-400 mt-1">O'qituvchi va o'quvchilar ro'yxatdan o'tgach, statistika shu yerda ko'rinadi</p>
          </div>
        )}
      </div>
      {showExitRating && <RatingModal onClose={() => { setShowExitRating(false); doExit() }} />}
    </div>
    </PullToRefresh>
  )
}
