import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BookOpen, Users, School, TrendingUp, Award, BarChart3 } from 'lucide-react'
import BiometricEnroll from '../../components/BiometricEnroll'

export default function TeacherProfile() {
  const name = localStorage.getItem('teacherName') || "O'qituvchi"
  const subject = localStorage.getItem('teacherSubject') || 'Matematika'
  const teacherClass = localStorage.getItem('teacherClass') || '7-A'
  const telegramId = localStorage.getItem('telegramId')

  const [students, setStudents] = useState([])
  const [riskData, setRiskData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      fetch('/api/users/students').then(r => r.json()).catch(() => ({ students: [] })),
      fetch(`/api/analysis/classroom-risks${telegramId ? `?telegram_id=${telegramId}` : ''}`).then(r => r.json()).catch(() => null),
    ]).then(([studentsData, risksData]) => {
      setStudents(Array.isArray(studentsData?.students) ? studentsData.students : [])
      setRiskData(risksData)
    }).finally(() => setLoading(false))
  }, [])

  const totalStudents = students.length
  const avgScore = totalStudents > 0
    ? Math.round(students.reduce((a, s) => a + (s.avg_score || 0), 0) / totalStudents)
    : 0
  const greenCount = riskData?.summary?.green_count || 0
  const yellowCount = riskData?.summary?.yellow_count || 0
  const redCount = riskData?.summary?.red_count || 0

  return (
    <div className="min-h-screen app-bg">
      <div className="glass-nav px-4 py-4">
        <div className="max-w-lg mx-auto flex items-center gap-3">
          <Link to="/teacher" className="p-2 hover:bg-gray-100 rounded-lg">
            <ArrowLeft className="w-5 h-5 text-gray-600" />
          </Link>
          <h1 className="text-lg font-bold text-gray-800">Mening profilim</h1>
        </div>
      </div>

      <div className="max-w-lg mx-auto p-4 space-y-4">
        {/* Shaxsiy ma'lumotlar */}
        <div className="glass-card rounded-2xl p-5 border-t-4 border-t-blue-500">
          <div className="flex items-center gap-4">
            <img src={localStorage.getItem('teacherGender') === 'female' ? '/avatars/teacher_female.jpg' : '/avatars/teacher_male.jpg'} alt="Avatar" className="w-20 h-20 rounded-full object-cover ring-2 ring-white shadow-sm" />
            <div>
              <h2 className="text-xl font-bold text-gray-900">{name}</h2>
              <div className="flex gap-2 mt-1">
                <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <BookOpen className="w-3 h-3" /> {subject}
                </span>
                <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <School className="w-3 h-3" /> {teacherClass} sinf
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Biometrika (faqat brauzer/PWA) */}
        <BiometricEnroll />

        {loading ? (
          <div className="bg-white rounded-xl p-8 text-center">
            <div className="animate-spin rounded-full h-10 w-10 border-4 border-blue-200 border-t-blue-500 mx-auto"></div>
          </div>
        ) : (
          <>
            {/* Statistika */}
            <div className="glass-card rounded-xl p-4">
              <h3 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-500" /> O'quv ko'rsatkichlarim
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-blue-50 rounded-lg text-center">
                  <Users className="w-5 h-5 text-blue-500 mx-auto mb-1" />
                  <p className="text-lg font-bold text-blue-700 tabular-nums">{totalStudents}</p>
                  <p className="text-[10px] text-blue-500">O'quvchilarim</p>
                </div>
                <div className="p-3 bg-green-50 rounded-lg text-center">
                  <TrendingUp className="w-5 h-5 text-green-500 mx-auto mb-1" />
                  <p className="text-lg font-bold text-green-700 tabular-nums">{avgScore}%</p>
                  <p className="text-[10px] text-green-500">O'rtacha ball</p>
                </div>
              </div>
            </div>

            {/* O'quvchilar holati */}
            <div className="glass-card rounded-xl p-4">
              <h3 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <Award className="w-4 h-4 text-yellow-500" /> O'quvchilar holati
              </h3>
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 bg-green-50 rounded-lg text-center border border-green-100">
                  <div className="w-3 h-3 bg-green-500 rounded-full mx-auto mb-1" aria-hidden="true"></div>
                  <p className="text-lg font-bold text-green-700 tabular-nums">{greenCount}</p>
                  <p className="text-[10px] text-green-600">Zo'r</p>
                </div>
                <div className="p-3 bg-yellow-50 rounded-lg text-center border border-yellow-100">
                  <div className="w-3 h-3 bg-yellow-500 rounded-full mx-auto mb-1" aria-hidden="true"></div>
                  <p className="text-lg font-bold text-yellow-700 tabular-nums">{yellowCount}</p>
                  <p className="text-[10px] text-yellow-600">O'rtacha</p>
                </div>
                <div className="p-3 bg-red-50 rounded-lg text-center border border-red-100">
                  <div className="w-3 h-3 bg-red-500 rounded-full mx-auto mb-1" aria-hidden="true"></div>
                  <p className="text-lg font-bold text-red-700 tabular-nums">{redCount}</p>
                  <p className="text-[10px] text-red-600">Yordam kerak</p>
                </div>
              </div>
            </div>

            {/* Top o'quvchilar */}
            {students.length > 0 && (
              <div className="glass-card rounded-xl p-4">
                <h3 className="text-sm font-semibold text-gray-800 mb-3">Eng yaxshi o'quvchilar</h3>
                <div className="space-y-2">
                  {[...students].sort((a, b) => b.avg_score - a.avg_score).slice(0, 5).map((s, i) => (
                    <div key={s.id} className="flex items-center justify-between py-2 border-b border-gray-50 last:border-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`}</span>
                        <p className="text-sm text-gray-700">{s.full_name}</p>
                      </div>
                      <span className={`text-sm font-bold ${
                        s.avg_score >= 80 ? 'text-success-700' : s.avg_score >= 60 ? 'text-accent-600' : 'text-danger-600'
                      }`}>{s.avg_score}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
