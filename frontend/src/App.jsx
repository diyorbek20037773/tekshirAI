import { useState, useEffect, lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import RoleSelect from './pages/RoleSelect'
import TeacherSetup from './pages/teacher/TeacherSetup'
import TeacherDashboard from './pages/teacher/TeacherDashboard'
import TeacherClass from './pages/teacher/TeacherClass'
import TeacherStudent from './pages/teacher/TeacherStudent'
import StudentSetup from './pages/student/StudentSetup'
import StudentHome from './pages/student/StudentHome'
import StudentProfile from './pages/student/StudentProfile'
import ParentSetup from './pages/parent/ParentSetup'
import ParentDashboard from './pages/parent/ParentDashboard'
import ParentProfile from './pages/parent/ParentProfile'
import TeacherProfile from './pages/teacher/TeacherProfile'
import DirectorSetup from './pages/director/DirectorSetup'
import DirectorDashboard from './pages/director/DirectorDashboard'
import DirectorProfile from './pages/director/DirectorProfile'
import ParentStudentSetup from './pages/parent_student/ParentStudentSetup'
import LessonsIndex from './pages/lessons/LessonsIndex'
import TopicList from './pages/lessons/TopicList'
import LessonViewer from './pages/lessons/LessonViewer'
import InstallPrompt from './components/InstallPrompt'
import ErrorBoundary from './components/ErrorBoundary'
import BrowserLogin from './pages/browser/BrowserLogin'
import BrowserRegister from './pages/browser/BrowserRegister'

// Virtual laboratoriya — og'ir 3D kod faqat kerak bo'lganda yuklanadi
const LabHome = lazy(() => import('./pages/lab/LabHome'))
const LabRun = lazy(() => import('./pages/lab/LabRun'))
// Xatodan xotiraga — viktorina + mnemonika + qayta sinov
const QuizPage = lazy(() => import('./pages/quiz/QuizPage'))

const LAB_ROLES = ['student', 'teacher', 'parent_student']

// Bir nechta rolga ruxsat (virtual laboratoriya: o'quvchi va o'qituvchi)
function RoleGuardAny({ roles, children }) {
  const savedRole = localStorage.getItem('userRole')
  if (!roles.includes(savedRole)) return <Navigate to="/" replace />
  return children
}

function LabFallback() {
  return (
    <div className="min-h-screen grid place-items-center bg-slate-950 text-sky-300 text-sm font-semibold">
      Laboratoriya yuklanmoqda…
    </div>
  )
}

function QuizFallback() {
  return (
    <div className="min-h-screen grid place-items-center bg-[#0f1f45] text-sky-200 text-sm font-semibold">
      Viktorina yuklanmoqda…
    </div>
  )
}

function RoleGuard({ role, children }) {
  const savedRole = localStorage.getItem('userRole')
  // parent_student foydalanuvchisi student va parent sahifalariga kirishi mumkin
  if (savedRole === 'parent_student' && (role === 'student' || role === 'parent')) return children
  if (savedRole !== role) return <Navigate to="/" replace />
  return children
}

// Rol ma'lumotlarini localStorage ga saqlash
function _saveRoleData(r, telegramId) {
  localStorage.setItem('userRole', r.role)
  localStorage.setItem('userId', r.id)
  localStorage.setItem('telegramId', String(telegramId))
  if (r.full_name) localStorage.setItem(`${r.role}Name`, r.full_name)
  if (r.maktab) localStorage.setItem(`${r.role}Maktab`, r.maktab)
  if (r.viloyat) localStorage.setItem(`${r.role}Viloyat`, r.viloyat)
  if (r.tuman) localStorage.setItem(`${r.role}Tuman`, r.tuman)
  if (r.grade) localStorage.setItem(`${r.role}Grade`, String(r.grade))
  if (r.class_letter) localStorage.setItem(`${r.role}ClassLetter`, r.class_letter)
  if (r.gender) localStorage.setItem(`${r.role}Gender`, r.gender)
  if (r.subject) localStorage.setItem(`${r.role}Subject`, r.subject)
}

function AutoLogin() {
  const navigate = useNavigate()
  const [checked, setChecked] = useState(false)
  const [roles, setRoles] = useState(null)

  // Ortga qaytish — browser back button ni ushlab qolish
  useEffect(() => {
    const handlePopState = () => {
      const savedRole = localStorage.getItem('userRole')
      const userId = localStorage.getItem('userId')
      if (savedRole && userId && !sessionStorage.getItem('loggedOut')) {
        navigate(`/${savedRole}`, { replace: true })
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [navigate])

  useEffect(() => {
    const checkAuth = async () => {
      // Agar logout qilingan bo'lsa — auto-login qilma
      if (sessionStorage.getItem('loggedOut')) {
        // Brauzerda (Telegram yo'q) logout — login sahifasiga
        if (!window.Telegram?.WebApp?.initDataUnsafe?.user) {
          navigate('/login', { replace: true })
          return
        }
        setChecked(true)
        return
      }

      // Agar rol menyusiga qaytish so'ralgan bo'lsa — rollarni ko'rsat, auto-redirect qilma
      const showMenu = sessionStorage.getItem('showRoleMenu')
      if (showMenu) {
        sessionStorage.removeItem('showRoleMenu')
      }

      // Telegram WebApp dan telegram_id olish
      const tgUser = window.Telegram?.WebApp?.initDataUnsafe?.user
      if (tgUser?.id) localStorage.setItem('telegramId', String(tgUser.id))
      const telegramId = tgUser?.id || localStorage.getItem('telegramId')

      if (telegramId && telegramId !== '0') {
        try {
          const res = await fetch(`/api/users/roles?telegram_id=${telegramId}`)
          if (res.ok) {
            const data = await res.json()
            if (data.roles && data.roles.length > 0) {
              setRoles(data.roles)

              // Agar showMenu — doim rol menyusini ko'rsat
              if (!showMenu) {
                if (data.roles.length === 1) {
                  const r = data.roles[0]
                  _saveRoleData(r, telegramId)
                  window.location.replace(`/${r.role}`)
                  return
                }

                const roleSet = new Set(data.roles.map(r => r.role))
                if (roleSet.has('parent') && roleSet.has('student') && data.roles.length === 2) {
                  const studentRole = data.roles.find(r => r.role === 'student')
                  const parentRole = data.roles.find(r => r.role === 'parent')
                  _saveRoleData(studentRole, telegramId)
                  localStorage.setItem('userRole', 'student')
                  localStorage.setItem('hasParentRole', 'true')
                  if (parentRole.full_name) localStorage.setItem('parentName', parentRole.full_name)
                  window.location.replace('/student')
                  return
                }
              }

              // Rol menyusini ko'rsat
              setChecked(true)
              return
            }
          }
        } catch (err) {
          console.error('Auto-login xatolik:', err)
        }
      }

      // Fallback: localStorage tekshirish
      const savedRole = localStorage.getItem('userRole')
      const userId = localStorage.getItem('userId')
      if (savedRole && userId) {
        window.location.replace(`/${savedRole}`)
        return
      }

      // Brauzer (Telegram yo'q) va sessiya yo'q — login sahifasiga yo'naltiramiz
      if (!tgUser) {
        navigate('/login', { replace: true })
        return
      }

      setChecked(true)
    }

    checkAuth()
  }, [navigate])

  // Telegram BackButton — rol tanlash sahifasidan Telegram ga qaytish
  useEffect(() => {
    if (!roles || roles.length <= 1) return
    const tg = window.Telegram?.WebApp
    if (tg?.BackButton) {
      tg.BackButton.show()
      const handler = () => tg.close()
      tg.BackButton.onClick(handler)
      return () => { tg.BackButton.offClick(handler); tg.BackButton.hide() }
    }
  }, [roles])

  // Rol tanlash UI (ko'p rolli foydalanuvchilar uchun)
  if (roles && roles.length > 1) {
    const selectRole = (r) => {
      try {
        sessionStorage.removeItem('loggedOut')
        _saveRoleData(r, localStorage.getItem('telegramId'))
        // replace ishlatamiz — back tugmasi rol tanlash sahifasiga qaytarmasin
        window.location.replace(`/${r.role}`)
      } catch (e) {
        console.error('selectRole xatosi:', e)
        window.location.replace(`/${r.role}`)
      }
    }

    const roleLabels = {
      student: "O'quvchi",
      teacher: "O'qituvchi",
      parent: 'Ota-ona',
      director: 'Maktab direktori',
    }

    const roleColors = {
      student: 'bg-success-100 text-success-700',
      teacher: 'bg-primary-100 text-primary-700',
      parent: 'bg-accent-100 text-accent-700',
      director: 'bg-purple-100 text-purple-700',
    }

    return (
      <div className="min-h-screen app-bg flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-6">
            <h1 className="text-2xl font-bold text-gray-900">Qaysi rolda kirasiz?</h1>
            <p className="text-gray-500 text-sm mt-1">Sizda bir nechta rol mavjud</p>
          </div>
          <div className="space-y-3">
            {roles.map((r, i) => (
              <button key={i} onClick={() => selectRole(r)}
                className="glass-card w-full rounded-2xl p-4 flex items-center gap-4 hover:bg-white transition-all active:scale-[0.98]">
                <div className={`px-3 py-1 rounded-lg text-sm font-semibold ${roleColors[r.role] || 'bg-gray-100 text-gray-700'}`}>
                  {roleLabels[r.role] || r.role}
                </div>
                <div className="text-left flex-1">
                  <p className="text-sm font-medium text-gray-800">{r.full_name}</p>
                  <p className="text-xs text-gray-400">{r.maktab || ''}</p>
                </div>
              </button>
            ))}
          </div>
          <button onClick={() => { setRoles(null); setChecked(true) }}
            className="w-full mt-4 min-h-[44px] text-primary-600 font-semibold text-sm hover:text-primary-800">
            Yangi rol qo'shish
          </button>
        </div>
      </div>
    )
  }

  if (!checked) return (
    <div className="min-h-screen app-bg flex items-center justify-center">
      <div className="animate-spin rounded-full h-10 w-10 border-4 border-primary-100 border-t-primary-500"></div>
    </div>
  )

  return <RoleSelect />
}

export default function App() {
  return (
    <>
      <InstallPrompt />
      <ErrorBoundary>
      <Routes>
      <Route path="/" element={<AutoLogin />} />

      {/* Brauzer (PWA) auth — Telegramsiz kirish */}
      <Route path="/login" element={<BrowserLogin />} />
      <Route path="/register" element={<BrowserRegister />} />

      {/* O'qituvchi */}
      <Route path="/teacher/setup" element={<TeacherSetup />} />
      <Route path="/teacher" element={<RoleGuard role="teacher"><TeacherDashboard /></RoleGuard>} />
      <Route path="/teacher/profile" element={<RoleGuard role="teacher"><TeacherProfile /></RoleGuard>} />
      <Route path="/teacher/class/:id" element={<RoleGuard role="teacher"><TeacherClass /></RoleGuard>} />
      <Route path="/teacher/student/:id" element={<RoleGuard role="teacher"><TeacherStudent /></RoleGuard>} />

      {/* O'quvchi */}
      <Route path="/student/setup" element={<StudentSetup />} />
      <Route path="/student" element={<RoleGuard role="student"><StudentHome /></RoleGuard>} />
      <Route path="/student/profile" element={<RoleGuard role="student"><StudentProfile /></RoleGuard>} />
      <Route path="/student/quiz" element={<RoleGuard role="student"><Suspense fallback={<QuizFallback />}><QuizPage /></Suspense></RoleGuard>} />
      <Route path="/teacher/lessons" element={<RoleGuard role="teacher"><LessonsIndex /></RoleGuard>} />
      <Route path="/teacher/lessons/:subject" element={<RoleGuard role="teacher"><TopicList /></RoleGuard>} />
      <Route path="/teacher/lessons/:subject/:topicId" element={<RoleGuard role="teacher"><LessonViewer /></RoleGuard>} />

      {/* Virtual laboratoriya */}
      <Route path="/lab" element={<RoleGuardAny roles={LAB_ROLES}><Suspense fallback={<LabFallback />}><LabHome /></Suspense></RoleGuardAny>} />
      <Route path="/lab/:slug" element={<RoleGuardAny roles={LAB_ROLES}><Suspense fallback={<LabFallback />}><LabRun /></Suspense></RoleGuardAny>} />

      {/* Ota-ona */}
      <Route path="/parent/setup" element={<ParentSetup />} />
      <Route path="/parent" element={<RoleGuard role="parent"><ParentDashboard /></RoleGuard>} />
      <Route path="/parent/profile" element={<RoleGuard role="parent"><ParentProfile /></RoleGuard>} />

      {/* Ota-ona + O'quvchi */}
      <Route path="/parent_student/setup" element={<ParentStudentSetup />} />

      {/* Maktab direktori */}
      <Route path="/director/setup" element={<DirectorSetup />} />
      <Route path="/director" element={<RoleGuard role="director"><DirectorDashboard /></RoleGuard>} />
      <Route path="/director/profile" element={<RoleGuard role="director"><DirectorProfile /></RoleGuard>} />
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </ErrorBoundary>
    </>
  )
}
