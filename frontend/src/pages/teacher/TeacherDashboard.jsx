import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Users, BookCheck, TrendingUp, Clock, LogOut, Camera, X, Send, Loader2, Image, Compass, ClipboardList, Plus, Trash2, ArrowLeft, Eye } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { getRandomTeacherQuote } from '../../data/quotes'
import { browserLogout, isBrowserMode } from '../../utils/session'
import { displaySubject } from '../../components/subject'
import RatingModal from '../../components/RatingModal'
import PullToRefresh from '../../components/PullToRefresh'
import { shouldShowRating, markRatingShown } from '../../utils/ratingHelper'
import { EXPERIMENTS, SUBJECTS as LAB_SUBJECTS, getExperiment } from '../../lab/engine/experiments'

// Lab subject id ('kimyo') -> display title ('Kimyo'); matches GRADE_SUBJECTS naming on the student side
const labSubjectTitle = (id) => LAB_SUBJECTS.find(s => s.id === id)?.title || id

// Seconds -> "m:ss"
const formatDuration = (sec) => {
  const s = Math.max(0, Math.round(sec || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// Join non-empty parts: ["7-sinf", "", "Fizika"] -> "7-sinf | Fizika" (no dangling separators)
const joinParts = (parts, sep = ' | ') => parts.filter(Boolean).join(sep)

// Long topic names collide on the chart axis — shorten them (full text stays in the tooltip)
const shortTick = (t) => {
  const str = String(t ?? '')
  return str.length > 12 ? `${str.slice(0, 11)}…` : str
}

// Half-credit problem (right method, small slip)
const isPartial = (p) => !p.is_correct && Number(p.score) > 0 && Number(p.score) < 1

function SkeletonBlock({ className = '' }) {
  return <div className={`bg-gray-200/70 rounded-xl animate-pulse ${className}`} />
}

function StatCard({ icon: Icon, title, value, color }) {
  const colors = {
    blue: 'bg-primary-50 text-primary-500',
    green: 'bg-success-50 text-success-500',
    yellow: 'bg-accent-50 text-accent-600',
    purple: 'bg-purple-50 text-purple-500',
  }
  return (
    <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${colors[color]}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs text-gray-500">{title}</p>
          <p className="text-xl font-bold text-gray-800">{value}</p>
        </div>
      </div>
    </div>
  )
}

export default function TeacherDashboard() {
  const navigate = useNavigate()
  const teacherName = localStorage.getItem('teacherName') || "O'qituvchi"
  const teacherMaktab = localStorage.getItem('teacherMaktab') || ''
  const teacherSubject = localStorage.getItem('teacherSubject') || ''
  const telegramId = localStorage.getItem('telegramId')

  const [students, setStudents] = useState([])
  const [riskData, setRiskData] = useState(null)
  const [recentSubs, setRecentSubs] = useState([])
  const [topicErrors, setTopicErrors] = useState([])
  const [globalStats, setGlobalStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notification, setNotification] = useState(null)
  const lastSubIdRef = React.useRef(null)
  const [teacherQuote] = useState(() => getRandomTeacherQuote())

  // Vazifa yuborish
  const [showAssignment, setShowAssignment] = useState(false)
  const [assignmentMode, setAssignmentMode] = useState(null) // 'camera' | 'check'
  const [cameraOpen, setCameraOpen] = useState(false)
  const [capturedImage, setCapturedImage] = useState(null)
  const [checking, setChecking] = useState(false)
  const [checkResult, setCheckResult] = useState(null)
  const [checkGrade, setCheckGrade] = useState(() => Number(localStorage.getItem('teacherGrade')) || 7)
  const checkGalleryRef = useRef(null)
  // Object URL for the captured photo — created once per image (not on every render) and revoked
  const capturedUrl = useMemo(() => (capturedImage ? URL.createObjectURL(capturedImage) : null), [capturedImage])
  useEffect(() => () => { if (capturedUrl) URL.revokeObjectURL(capturedUrl) }, [capturedUrl])
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)

  // Topshiriqlar
  const [showNewAssignment, setShowNewAssignment] = useState(false)
  const [assignments, setAssignments] = useState([])
  const [assignTitle, setAssignTitle] = useState('')
  const [assignDesc, setAssignDesc] = useState('')
  const [assignGrade, setAssignGrade] = useState(7)
  const [assignSubject, setAssignSubject] = useState(teacherSubject || 'Matematika')
  const [assignSaving, setAssignSaving] = useState(false)
  const [assignImage, setAssignImage] = useState(null)
  const assignImageRef = useRef(null)
  // Topshiriq turi: 'normal' (daftar rasmi) | 'lab' (virtual laboratoriya)
  const [assignType, setAssignType] = useState('normal')
  const [assignLabSlug, setAssignLabSlug] = useState(EXPERIMENTS[0]?.slug || '')

  // Apply a lab experiment to the form: subject follows the experiment, title is prefilled
  // when empty or still holding another experiment's auto-filled title
  const applyLabExperiment = (slug) => {
    const exp = getExperiment(slug)
    setAssignLabSlug(slug)
    if (!exp) return
    setAssignSubject(labSubjectTitle(exp.subject))
    setAssignTitle(prev => (!prev.trim() || EXPERIMENTS.some(e => e.title === prev.trim())) ? exp.title : prev)
  }

  const changeAssignType = (type) => {
    if (type === assignType) return
    setAssignType(type)
    if (type === 'lab') {
      applyLabExperiment(assignLabSlug || EXPERIMENTS[0]?.slug)
      setAssignImage(null)
      if (assignImageRef.current) assignImageRef.current.value = ''
    } else {
      setAssignSubject(teacherSubject || 'Matematika')
      setAssignTitle(prev => EXPERIMENTS.some(e => e.title === prev.trim()) ? '' : prev)
    }
  }

  // Topshiriq detail view uchun
  const [selectedAssignment, setSelectedAssignment] = useState(null)
  const [assignmentSubmissions, setAssignmentSubmissions] = useState([])
  const [labResults, setLabResults] = useState([])
  const [loadingSubmissions, setLoadingSubmissions] = useState(false)
  const [selectedSubmission, setSelectedSubmission] = useState(null)
  const [loadingSubmissionDetail, setLoadingSubmissionDetail] = useState(false)

  // Topshiriqni tanlash — o'quvchilar ro'yxatini yuklash
  const openAssignmentDetail = async (a) => {
    setSelectedAssignment(a)
    setSelectedSubmission(null)
    setLoadingSubmissions(true)
    // Laboratoriya topshirig'i — natijalar lab urinishlaridan olinadi
    if (a.lab_experiment) {
      try {
        const res = await fetch(`/api/lab/assignment/${a.id}/results?telegram_id=${telegramId}`)
        setLabResults(res.ok ? await res.json() : [])
      } catch {
        setLabResults([])
      }
      setLoadingSubmissions(false)
      return
    }
    try {
      const res = await fetch(`/api/assignments/${a.id}/submissions?telegram_id=${telegramId}`)
      if (res.ok) {
        setAssignmentSubmissions(await res.json())
      } else {
        setAssignmentSubmissions([])
      }
    } catch {
      setAssignmentSubmissions([])
    }
    setLoadingSubmissions(false)
  }

  // Submission tanlash — tafsilot yuklash
  const openSubmissionDetail = async (submissionId) => {
    setLoadingSubmissionDetail(true)
    try {
      const res = await fetch(`/api/assignments/submission/${submissionId}?telegram_id=${telegramId}`)
      if (res.ok) {
        setSelectedSubmission(await res.json())
      }
    } catch {}
    setLoadingSubmissionDetail(false)
  }

  // Topshiriqlarni sana bo'yicha guruhlash
  const groupedAssignments = useMemo(() => {
    const groups = {}
    for (const a of assignments) {
      const d = a.created_at ? new Date(a.created_at).toLocaleDateString('uz') : "Noma'lum"
      if (!groups[d]) groups[d] = []
      groups[d].push(a)
    }
    return groups
  }, [assignments])

  const fetchAssignments = () => {
    if (!telegramId) return
    fetch(`/api/assignments/teacher?telegram_id=${telegramId}`)
      .then(r => r.json()).then(setAssignments).catch(() => {})
  }
  useEffect(() => { fetchAssignments() }, [telegramId])

  const handleCreateAssignment = async () => {
    if (!assignTitle.trim()) {
      alert('Iltimos, topshiriq nomini kiriting')
      return
    }
    const isLab = assignType === 'lab' && !!assignLabSlug
    setAssignSaving(true)
    try {
      const res = await fetch('/api/assignments/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teacher_telegram_id: Number(telegramId),
          title: assignTitle.trim(),
          description: assignDesc.trim() || null,
          // Subjects are stored lowercase everywhere else (check API, analytics)
          subject: (assignSubject || '').trim().toLowerCase(),
          grade: assignGrade,
          lab_experiment: isLab ? assignLabSlug : null,
        }),
      })
      if (res.ok) {
        const data = await res.json()
        // Rasm yuklash (agar tanlangan bo'lsa; laboratoriya topshirig'ida rasm yo'q)
        if (!isLab && assignImage && data.id) {
          const formData = new FormData()
          formData.append('file', assignImage)
          await fetch(`/api/assignments/${data.id}/image`, { method: 'POST', body: formData }).catch(() => {})
        }
        setAssignTitle('')
        setAssignDesc('')
        setAssignImage(null)
        if (assignImageRef.current) assignImageRef.current.value = ''
        if (isLab) {
          setAssignType('normal')
          setAssignSubject(teacherSubject || 'Matematika')
        }
        setShowNewAssignment(false)
        fetchAssignments()
      }
    } catch {}
    setAssignSaving(false)
  }

  const handleDeleteAssignment = async (id) => {
    if (!confirm("O'chirishni xohlaysizmi?")) return
    await fetch(`/api/assignments/${id}?telegram_id=${telegramId}`, { method: 'DELETE' }).catch(() => {})
    fetchAssignments()
  }

  const fetchData = () => {
    // O'qituvchi faqat o'z fani va maktabi bo'yicha ma'lumotlarni ko'radi
    const params = new URLSearchParams()
    if (teacherMaktab) params.append('maktab', teacherMaktab)
    if (teacherSubject) params.append('subject', teacherSubject.toLowerCase())
    const q = params.toString() ? `&${params.toString()}` : ''
    const qStart = params.toString() ? `?${params.toString()}` : ''
    const studentsParams = new URLSearchParams()
    if (teacherMaktab) studentsParams.append('maktab', teacherMaktab)
    const risksParams = new URLSearchParams()
    // Backend scopes risks to the teacher (telegram_id) or school; without either it returns empty lists
    if (telegramId) risksParams.append('telegram_id', telegramId)
    if (teacherMaktab) risksParams.append('maktab', teacherMaktab)
    if (teacherSubject) risksParams.append('subject', teacherSubject.toLowerCase())
    const risksQ = risksParams.toString() ? `?${risksParams.toString()}` : ''
    Promise.all([
      fetch(`/api/users/students${studentsParams.toString() ? `?${studentsParams.toString()}` : ''}`).then(r => r.json()).catch(() => ({ students: [] })),
      fetch(`/api/analysis/classroom-risks${risksQ}`).then(r => r.json()).catch(() => null),
      fetch(`/api/dashboard/recent-all?limit=10${q}`).then(r => r.json()).catch(() => []),
      fetch(`/api/dashboard/topic-errors-all${qStart}`).then(r => r.json()).catch(() => []),
      fetch(`/api/dashboard/stats-all${qStart}`).then(r => r.json()).catch(() => null),
    ]).then(([studentsData, risksData, recentRaw, errors, stats]) => {
      let recent = recentRaw
      setStudents(Array.isArray(studentsData?.students) ? studentsData.students : [])
      setRiskData(risksData)
      setTopicErrors(Array.isArray(errors) ? errors : [])
      setGlobalStats(stats)
      if (!Array.isArray(recent)) recent = []

      if (recent.length > 0 && lastSubIdRef.current && recent[0].id !== lastSubIdRef.current) {
        const newSub = recent[0]
        setNotification({
          name: newSub.student_name,
          gender: newSub.student_gender,
          subject: newSub.subject,
          score: newSub.score,
          correct: newSub.correct_count,
          total: newSub.total_problems,
        })
        setTimeout(() => setNotification(null), 8000)
      }
      if (recent.length > 0) lastSubIdRef.current = recent[0].id
      setRecentSubs(recent)
    }).finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchData()
    const interval = setInterval(fetchData, 10000)
    return () => clearInterval(interval)
  }, [])

  // Stop the camera stream if the page unmounts while it is open
  useEffect(() => () => {
    if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop())
  }, [])

  // Kamera funksiyalari
  const openCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraOpen(true)
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play()
        }
      }, 100)
    } catch (err) {
      alert("Kamera ochilmadi. «Galereyadan» tugmasi orqali rasm yuklang yoki brauzer sozlamalaridan kameraga ruxsat bering.")
    }
  }, [])

  const closeCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
    setCameraOpen(false)
  }, [])

  const takePhoto = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return
    const video = videoRef.current
    const canvas = canvasRef.current
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d').drawImage(video, 0, 0)
    closeCamera()
    canvas.toBlob(blob => {
      if (blob) setCapturedImage(blob)
    }, 'image/jpeg', 0.85)
  }, [closeCamera])

  // O'qituvchi o'zi tekshirish (dars paytida)
  const handleTeacherCheck = async () => {
    if (!capturedImage) return
    setChecking(true)
    setCheckResult(null)
    try {
      const formData = new FormData()
      formData.append('image', capturedImage, 'teacher_check.jpg')
      formData.append('subject', teacherSubject.toLowerCase() || 'matematika')
      formData.append('grade', String(checkGrade))
      formData.append('telegram_id', telegramId || '0')

      const res = await fetch('/api/check/homework', { method: 'POST', body: formData })
      const data = await res.json().catch(() => ({}))
      if (data.success && data.result) {
        setCheckResult(data.result)
      } else {
        const msg = data.message || data.error_message
        setCheckResult({ error: msg && !msg.startsWith('Xatolik:') ? msg : "Tekshirib bo'lmadi. Rasmni aniqroq qilib qayta urinib ko'ring." })
      }
    } catch {
      setCheckResult({ error: "Server bilan aloqa yo'q" })
    }
    setChecking(false)
  }

  const totalStudents = students.length
  // Copy before sorting — Array.prototype.sort mutates React state in place
  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => (b.avg_score || 0) - (a.avg_score || 0)),
    [students]
  )
  const avgScore = globalStats?.avg_score || 0

  // Brauzer rejimi: Back closes the open detail view (submission → assignment → dashboard)
  // instead of sending a logged-in teacher to the role picker.
  const detailDepth = selectedSubmission ? 2 : selectedAssignment ? 1 : 0
  const poppingRef = useRef(false)
  const closeTopDetail = () => {
    if (selectedSubmission) {
      setSelectedSubmission(null)
    } else {
      setSelectedAssignment(null)
      setAssignmentSubmissions([])
      setLabResults([])
    }
  }
  const goBackDetail = () => {
    if (isBrowserMode() && window.history.state?.tekshirDetail) {
      window.history.back() // popstate handler below closes the view
      return
    }
    closeTopDetail()
  }
  useEffect(() => {
    if (!isBrowserMode() || detailDepth === 0) return
    if (poppingRef.current) {
      poppingRef.current = false // entry for this depth already exists
    } else {
      window.history.pushState({ tekshirDetail: detailDepth }, '', window.location.href)
    }
    const onPop = () => {
      poppingRef.current = true
      closeTopDetail()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailDepth])

  // Orqaga — rol menyusiga qaytish (faqat Telegram Mini App ichida)
  useEffect(() => {
    if (isBrowserMode()) return
    window.history.pushState(null, '', window.location.href)
    const handlePopState = () => {
      sessionStorage.setItem('showRoleMenu', 'true')
      window.location.href = '/'
    }
    window.addEventListener('popstate', handlePopState)
    // Telegram BackButton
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
  const handleLogout = () => {
    if (browserLogout()) return
    setShowExitRating(true)
  }

  // === SUBMISSION TAFSILOTI VIEW (o'quvchi yechgan rasmi + AI natija) ===
  if (selectedSubmission) {
    const probs = selectedSubmission.ai_result?.problems || []
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="bg-white border-b border-gray-200 px-4 py-3 sticky top-0 z-10">
          <div className="max-w-lg mx-auto flex items-center gap-3">
            <button onClick={goBackDetail} className="p-1.5 rounded-lg hover:bg-gray-100" aria-label="Orqaga">
              <ArrowLeft className="w-5 h-5 text-gray-600" />
            </button>
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-gray-800 truncate">{selectedSubmission.student_name}</h2>
              <p className="text-[11px] text-gray-500">
                {joinParts([
                  displaySubject(selectedSubmission.subject),
                  selectedSubmission.grade ? `${selectedSubmission.grade}-sinf` : '',
                  selectedSubmission.created_at ? new Date(selectedSubmission.created_at).toLocaleString('uz') : '',
                ], ' · ')}
              </p>
            </div>
          </div>
        </div>

        <div className="max-w-lg mx-auto p-4 space-y-4">
          {/* Rasm */}
          {selectedSubmission.image_url && (
            <div className="bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100">
              <img src={selectedSubmission.image_url} alt="Vazifa" className="w-full max-h-96 object-contain bg-gray-50" />
            </div>
          )}

          {/* Baho */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-success-50 rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-success-600">{Math.round(selectedSubmission.score || 0)}%</p>
              <p className="text-[10px] text-gray-500">Ball</p>
            </div>
            <div className="bg-primary-50 rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-primary-600">{selectedSubmission.correct_count}/{selectedSubmission.total_problems}</p>
              <p className="text-[10px] text-gray-500">To'g'ri</p>
            </div>
            <div className="bg-danger-50 rounded-xl p-3 text-center">
              <p className="text-2xl font-bold text-danger-600">{selectedSubmission.incorrect_count}</p>
              <p className="text-[10px] text-gray-500">Xato</p>
            </div>
          </div>

          {/* Masalalar */}
          {probs.length > 0 && (
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100">
              <h3 className="text-sm font-bold text-gray-800 mb-3">Masalalar tahlili</h3>
              <div className="space-y-2">
                {probs.map((p, i) => (
                  <div key={i} className={`p-3 rounded-xl border ${p.is_correct ? 'bg-success-50 border-success-100' : isPartial(p) ? 'bg-accent-50 border-accent-100' : 'bg-danger-50 border-danger-100'}`}>
                    <div className="flex items-start gap-2">
                      <span className={`mt-0.5 ${isPartial(p) ? 'font-bold text-accent-600' : ''}`}>{p.is_correct ? '✅' : isPartial(p) ? '½' : '❌'}</span>
                      <div className="flex-1">
                        <p className="text-sm font-medium text-gray-700">{p.label || `${p.number ?? i + 1}-masala`}: {p.problem_text}</p>
                        {String(p.reading_confidence || '').toLowerCase() === 'low' && (
                          <span className="inline-block mt-1 text-[10px] bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full font-medium">
                            ✍️ Yozuv noaniq — tasdiqlang
                          </span>
                        )}
                        {p.student_solution && <p className="text-xs text-gray-500 mt-0.5">Yechim: {p.student_solution}</p>}
                        {!p.is_correct && (
                          <div className="mt-2 space-y-1">
                            {p.error_explanation && <p className="text-xs text-danger-600">💡 {p.error_explanation}</p>}
                            {p.correct_answer && <p className="text-xs text-success-600">✏️ To'g'ri: {p.correct_answer}</p>}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedSubmission.ai_result?.recommendation && (
            <div className="bg-primary-50 rounded-xl p-3">
              <p className="text-xs text-primary-700">📌 {selectedSubmission.ai_result.recommendation}</p>
            </div>
          )}
        </div>
      </div>
    )
  }

  // === ASSIGNMENT DETAIL VIEW (o'quvchilar ro'yxati) ===
  if (selectedAssignment) {
    const labExp = selectedAssignment.lab_experiment ? getExperiment(selectedAssignment.lab_experiment) : null
    return (
      <div className="min-h-screen bg-gray-50">
        <div className="bg-white border-b border-gray-200 px-4 py-3 sticky top-0 z-10">
          <div className="max-w-lg mx-auto flex items-center gap-3">
            <button onClick={goBackDetail} className="p-1.5 rounded-lg hover:bg-gray-100" aria-label="Orqaga">
              <ArrowLeft className="w-5 h-5 text-gray-600" />
            </button>
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-gray-800 truncate">{selectedAssignment.title}</h2>
              <p className="text-[11px] text-gray-500">
                {joinParts([
                  displaySubject(selectedAssignment.subject),
                  selectedAssignment.grade ? `${selectedAssignment.grade}-sinf` : '',
                  selectedAssignment.created_at ? new Date(selectedAssignment.created_at).toLocaleDateString('uz') : '',
                ], ' · ')}
              </p>
            </div>
          </div>
        </div>

        <div className="max-w-lg mx-auto p-4 space-y-3">
          {selectedAssignment.description && (
            <div className="bg-white rounded-xl p-3 border border-gray-100">
              <p className="text-sm text-gray-700">{selectedAssignment.description}</p>
            </div>
          )}

          {selectedAssignment.lab_experiment && (
            <div className="bg-cyan-50 rounded-xl p-3 border border-cyan-100 flex items-center gap-3">
              <span className="text-2xl">{labExp?.icon || '🧪'}</span>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-semibold text-cyan-700 uppercase tracking-wide">Virtual laboratoriya</p>
                <p className="text-sm font-medium text-gray-800 truncate">{labExp?.title || selectedAssignment.lab_experiment}</p>
              </div>
            </div>
          )}

          {loadingSubmissions ? (
            <div className="text-center py-8">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary-500" />
              <p className="text-xs text-gray-500 mt-2">Yuklanmoqda...</p>
            </div>
          ) : selectedAssignment.lab_experiment ? (
            labResults.length === 0 ? (
              <div className="bg-white rounded-xl p-8 text-center border border-gray-100">
                <ClipboardList className="w-12 h-12 text-gray-300 mx-auto mb-2" />
                <p className="text-sm text-gray-500">Hali hech kim bajarmagan</p>
                <p className="text-xs text-gray-400 mt-1">O'quvchilar tajribani laboratoriyada yakunlagach, natijalari shu yerda ko'rinadi.</p>
              </div>
            ) : (
              <div className="bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100">
                <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-800">Bajarganlar</h3>
                  <span className="text-xs bg-primary-100 text-primary-700 px-2 py-0.5 rounded-full">{labResults.length}</span>
                </div>
                <div className="divide-y divide-gray-100">
                  {labResults.map(r => {
                    const best = r.best || {}
                    const lastAt = r.latest?.created_at
                    return (
                      <div key={r.student_id} className="px-4 py-3 flex items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-800 truncate">{r.student_name}</p>
                          <p className="text-[10px] text-gray-400">
                            {r.grade}-sinf {r.class_letter || ''} · {r.attempts} urinish · {lastAt ? new Date(lastAt).toLocaleDateString('uz') : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={`text-sm font-bold ${
                            best.score >= 4 ? 'text-emerald-600' : best.score === 3 ? 'text-amber-600' : 'text-red-500'
                          }`}>Baho: {best.score ?? '—'}</p>
                          <p className="text-[10px] text-gray-400">{best.mistakes ?? 0} xato · {formatDuration(best.duration_sec)}</p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          ) : assignmentSubmissions.length === 0 ? (
            <div className="bg-white rounded-xl p-8 text-center border border-gray-100">
              <ClipboardList className="w-12 h-12 text-gray-300 mx-auto mb-2" />
              <p className="text-sm text-gray-500">Hali hech kim bajarmagan</p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl overflow-hidden shadow-sm border border-gray-100">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-800">Bajarganlar</h3>
                <span className="text-xs bg-primary-100 text-primary-700 px-2 py-0.5 rounded-full">{assignmentSubmissions.length}</span>
              </div>
              <div className="divide-y divide-gray-100">
                {assignmentSubmissions.map((s, i) => (
                  <button key={s.student_id} onClick={() => openSubmissionDetail(s.latest_submission_id)}
                    className="w-full px-4 py-3 flex items-center gap-3 hover:bg-gray-50 transition text-left">
                    <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                      i === 0 ? 'bg-yellow-100 text-yellow-700' : i === 1 ? 'bg-gray-100 text-gray-600' : i === 2 ? 'bg-orange-100 text-orange-700' : 'bg-gray-50 text-gray-500'
                    }`}>{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{s.student_name}</p>
                      <p className="text-[10px] text-gray-400">
                        {s.grade}-sinf {s.class_letter || ''} · {s.attempts} urinish · {s.last_attempt_at ? new Date(s.last_attempt_at).toLocaleDateString('uz') : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className={`text-sm font-bold ${
                        s.latest_score >= 80 ? 'text-emerald-600' : s.latest_score >= 60 ? 'text-amber-600' : 'text-red-500'
                      }`}>{Math.round(s.latest_score)}%</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {loadingSubmissionDetail && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
            <Loader2 className="w-8 h-8 animate-spin text-white" />
          </div>
        )}
      </div>
    )
  }

  // Kamera fullscreen
  if (cameraOpen) {
    return (
      <div className="fixed inset-0 bg-black z-50 flex flex-col">
        <video ref={videoRef} autoPlay playsInline muted className="flex-1 object-cover" />
        <canvas ref={canvasRef} className="hidden" />
        <div className="absolute top-4 right-4">
          <button onClick={closeCamera} className="bg-black/50 text-white p-2 rounded-full">
            <X className="w-6 h-6" />
          </button>
        </div>
        <div className="absolute bottom-0 left-0 right-0 pb-8 pt-4 flex justify-center bg-gradient-to-t from-black/80 to-transparent">
          <button onClick={takePhoto}
            className="w-20 h-20 rounded-full border-4 border-white bg-white/20 active:bg-white/40 transition flex items-center justify-center">
            <div className="w-16 h-16 rounded-full bg-white" />
          </button>
        </div>
        <p className="absolute bottom-2 left-0 right-0 text-center text-white/60 text-xs">Daftarni kameraga to'g'rilang</p>
      </div>
    )
  }

  return (
    <PullToRefresh>
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-4 py-4">
        <div className="max-w-lg mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-gray-800">Salom, {teacherName.split(' ')[0]}!</h1>
            <p className="text-xs text-gray-500">{teacherMaktab || "O'qituvchi paneli"}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/teacher/profile">
              <img src={localStorage.getItem('teacherGender') === 'female' ? '/avatars/teacher_female.jpg' : '/avatars/teacher_male.jpg'} alt="Profil" className="w-9 h-9 rounded-full object-cover border-2 border-gray-200" />
            </Link>
            <button onClick={handleLogout} className="p-2 text-gray-400 hover:text-red-500">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto p-4 space-y-5">
        {/* Notification */}
        {notification && (
          <div className="bg-gradient-to-r from-blue-500 to-blue-600 rounded-xl p-4 text-white shadow-lg animate-pulse">
            <div className="flex items-center gap-3">
              <img src={notification.gender === 'female' ? '/avatars/girl.jpg' : '/avatars/boy.jpg'}
                alt="" className="w-12 h-12 rounded-full object-cover border-2 border-white/40" />
              <div className="flex-1">
                <p className="text-sm font-bold">Yangi natija!</p>
                <p className="text-xs text-blue-100">
                  <span className="font-semibold text-white">{notification.name}</span>{' '}
                  {notification.subject ? `${displaySubject(notification.subject)} fanidan vazifa tekshirdi` : 'vazifa tekshirdi'}
                </p>
                <p className="text-xs text-blue-100 mt-0.5">
                  Natija: <span className="font-bold text-white">{notification.score}%</span> ({notification.correct}/{notification.total})
                </p>
              </div>
              <button onClick={() => setNotification(null)} className="text-white/60 hover:text-white p-1" aria-label="Yopish">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Hikmatli so'z */}
        <div className="bg-primary-50 rounded-xl px-4 py-3 border border-primary-100">
          <p className="text-xs text-primary-700 italic">"{teacherQuote.text}"</p>
          {teacherQuote.author && <p className="text-[10px] text-primary-400 mt-0.5">— {teacherQuote.author}</p>}
        </div>

        {/* === VAZIFA TEKSHIRISH / YUBORISH === */}
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <h2 className="text-base font-semibold text-gray-800 mb-3">Dars vaqtida tekshirish</h2>
          <p className="text-xs text-gray-500 mb-3">O'quvchi daftarini suratga olib, AI orqali tekshiring</p>

          <div className="flex items-center gap-2 mb-3">
            <label htmlFor="check-grade" className="text-xs text-gray-500">Sinf</label>
            <select id="check-grade" value={checkGrade} onChange={e => setCheckGrade(Number(e.target.value))}
              disabled={checking}
              className="px-2 py-1.5 rounded-lg border border-gray-200 text-sm bg-white">
              {Array.from({ length: 11 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}-sinf</option>)}
            </select>
            {teacherSubject && <span className="text-xs text-gray-400">· {displaySubject(teacherSubject)}</span>}
          </div>

          {!capturedImage && !checkResult && (
            <div className="grid grid-cols-2 gap-2">
              <button onClick={openCamera}
                className="flex items-center justify-center gap-2 bg-primary-500 text-white py-3 rounded-xl font-semibold hover:bg-primary-600 transition active:scale-95">
                <Camera className="w-5 h-5" /> Suratga olish
              </button>
              <button onClick={() => checkGalleryRef.current?.click()}
                className="flex items-center justify-center gap-2 bg-white border border-primary-200 text-primary-600 py-3 rounded-xl font-semibold hover:bg-primary-50 transition active:scale-95">
                <Image className="w-5 h-5" /> Galereyadan
              </button>
            </div>
          )}
          <input ref={checkGalleryRef} type="file" accept="image/*" className="hidden"
            onChange={e => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f && (!f.type || f.type.startsWith('image/'))) setCapturedImage(f)
            }} />

          {capturedImage && !checkResult && (
            <div className="space-y-3">
              <div className="relative">
                {capturedUrl && (
                  <img src={capturedUrl} alt="Olingan rasm"
                    className="w-full max-h-96 object-contain rounded-xl border border-gray-200 bg-gray-50" />
                )}
                <button onClick={() => setCapturedImage(null)} aria-label="Rasmni olib tashlash"
                  className="absolute top-2 right-2 bg-black/50 text-white p-1.5 rounded-full">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <button onClick={handleTeacherCheck} disabled={checking}
                className="w-full flex items-center justify-center gap-2 bg-success-500 text-white py-3 rounded-xl font-semibold hover:bg-success-600 transition disabled:opacity-50">
                {checking ? <><Loader2 className="w-5 h-5 animate-spin" /> Tekshirilmoqda… (15–40 soniya)</> : <><BookCheck className="w-5 h-5" /> AI bilan tekshirish</>}
              </button>
            </div>
          )}

          {checkResult && (
            <div className="space-y-3">
              {checkResult.error ? (
                <div className="bg-danger-50 border border-danger-200 rounded-xl p-4">
                  <p className="text-sm text-danger-700">{checkResult.error}</p>
                </div>
              ) : (
                <>
                  <div className="text-center">
                    <span className="text-4xl">{checkResult.score_percentage >= 80 ? '🏆' : checkResult.score_percentage >= 60 ? '👍' : '📚'}</span>
                    <p className="text-2xl font-bold text-gray-800 mt-1">{checkResult.score_percentage}%</p>
                    <p className="text-sm text-gray-500">{checkResult.correct_count}/{checkResult.total_problems} to'g'ri</p>
                  </div>

                  <div className="space-y-2">
                    {(checkResult.problems || []).map((p, i) => (
                      <div key={i} className={`p-3 rounded-xl ${p.is_correct ? 'bg-success-50 border border-success-100' : isPartial(p) ? 'bg-accent-50 border border-accent-100' : 'bg-danger-50 border border-danger-100'}`}>
                        <div className="flex items-start gap-2">
                          <span className={isPartial(p) ? 'font-bold text-accent-600' : ''}>{p.is_correct ? '✅' : isPartial(p) ? '½' : '❌'}</span>
                          <div className="flex-1">
                            <p className="text-sm font-medium text-gray-700">{p.label || `${p.number ?? i + 1}-masala`}: {p.problem_text}</p>
                            {String(p.reading_confidence || '').toLowerCase() === 'low' && (
                              <span className="inline-block mt-1 text-[10px] bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full font-medium">
                                ✍️ Yozuv noaniq — tasdiqlang
                              </span>
                            )}
                            {!p.is_correct && p.correct_answer && (
                              <p className="text-xs text-success-600 mt-1">To'g'ri javob: {p.correct_answer}</p>
                            )}
                            {!p.is_correct && p.error_explanation && (
                              <p className="text-xs text-danger-600 mt-1">{p.error_explanation}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {checkResult.weak_topics?.length > 0 && (
                    <div className="bg-accent-50 rounded-xl p-3">
                      <p className="text-xs font-medium text-accent-700">Mashq kerak: {checkResult.weak_topics.join(', ')}</p>
                    </div>
                  )}
                </>
              )}
              <button onClick={() => { setCheckResult(null); setCapturedImage(null) }}
                className="w-full bg-gray-100 text-gray-700 py-2.5 rounded-xl font-medium hover:bg-gray-200 transition">
                Yangi tekshirish
              </button>
            </div>
          )}
        </div>

        {/* === INTERAKTIV 3D DARSLAR === */}
        <button
          onClick={() => navigate('/teacher/lessons')}
          className="w-full bg-gradient-to-r from-cyan-500 to-blue-600 rounded-xl p-4 text-left hover:shadow-lg transition-all active:scale-[0.98] flex items-center gap-3 mb-1"
        >
          <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center text-2xl flex-shrink-0">
            🧬
          </div>
          <div className="flex-1 min-w-0 text-white">
            <div className="text-sm font-bold">Interaktiv 3D darslar</div>
            <div className="text-xs text-white/80 mt-0.5">Biologiya, kimyo, fizika, astronomiya</div>
          </div>
          <span className="text-white/70 text-xl">→</span>
        </button>

        {/* === VIRTUAL LABORATORIYA === */}
        <button
          onClick={() => navigate('/lab')}
          className="w-full bg-gradient-to-r from-emerald-500 to-teal-600 rounded-xl p-4 text-left hover:shadow-lg transition-all active:scale-[0.98] flex items-center gap-3 mb-1"
        >
          <div className="w-12 h-12 bg-white/20 rounded-xl flex items-center justify-center text-2xl flex-shrink-0">
            🧪
          </div>
          <div className="flex-1 min-w-0 text-white">
            <div className="text-sm font-bold">Virtual laboratoriya</div>
            <div className="text-xs text-white/80 mt-0.5">Kimyo va fizika tajribalari — qo'l harakati bilan</div>
          </div>
          <span className="text-white/70 text-xl">→</span>
        </button>

        {/* === TOPSHIRIQ YUBORISH === */}
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-gray-800 flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-primary-500" /> Topshiriqlar
            </h2>
            <button onClick={() => setShowNewAssignment(!showNewAssignment)}
              className="flex items-center gap-1 text-xs font-medium text-primary-600 bg-primary-50 px-3 py-1.5 rounded-lg hover:bg-primary-100">
              <Plus className="w-4 h-4" /> Yangi
            </button>
          </div>

          {showNewAssignment && (
            <div className="bg-gray-50 rounded-xl p-3 mb-3 space-y-2">
              {/* Topshiriq turi */}
              <div className="grid grid-cols-2 gap-1 bg-gray-200/70 p-1 rounded-lg">
                {[
                  { id: 'normal', label: 'Oddiy topshiriq' },
                  { id: 'lab', label: '🧪 Virtual laboratoriya' },
                ].map(t => (
                  <button key={t.id} type="button" onClick={() => changeAssignType(t.id)}
                    className={`py-1.5 rounded-md text-xs font-medium transition ${
                      assignType === t.id ? 'bg-white text-primary-600 shadow-sm' : 'text-gray-600 hover:text-gray-800'
                    }`}>
                    {t.label}
                  </button>
                ))}
              </div>
              {assignType === 'lab' && (
                <div>
                  <label className="text-xs text-gray-500">Tajriba</label>
                  <select value={assignLabSlug} onChange={e => applyLabExperiment(e.target.value)}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-sm bg-white">
                    {LAB_SUBJECTS.map(subj => (
                      <optgroup key={subj.id} label={`${subj.icon} ${subj.title}`}>
                        {EXPERIMENTS.filter(e => e.subject === subj.id).map(e => (
                          <option key={e.slug} value={e.slug}>{e.icon} {e.title} · {e.grade}-sinf</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <p className="text-[10px] text-gray-400 mt-0.5">O'quvchi tajribani 3D laboratoriyada bajaradi, baho avtomatik qo'yiladi.</p>
                </div>
              )}
              <div>
                <input type="text" value={assignTitle} onChange={e => setAssignTitle(e.target.value)}
                  placeholder="Topshiriq nomi (masalan: 5-bob, 3-mashq) *"
                  className={`w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 ${!assignTitle.trim() ? 'border-red-300 bg-red-50/30' : 'border-gray-200'}`} />
                {!assignTitle.trim() && (
                  <p className="text-[10px] text-red-500 mt-0.5">Topshiriq nomi majburiy</p>
                )}
              </div>
              <textarea value={assignDesc} onChange={e => setAssignDesc(e.target.value)}
                placeholder="Topshiriq matni (ixtiyoriy)"
                rows={3}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400 resize-none" />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-gray-500">Sinf</label>
                  <select value={assignGrade} onChange={e => setAssignGrade(Number(e.target.value))}
                    className="w-full px-2 py-1.5 rounded-lg border border-gray-200 text-sm bg-white">
                    {Array.from({ length: 11 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}-sinf</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500">Fan</label>
                  <input type="text" value={assignSubject} onChange={e => setAssignSubject(e.target.value)}
                    readOnly={assignType === 'lab'}
                    className={`w-full px-2 py-1.5 rounded-lg border border-gray-200 text-sm ${assignType === 'lab' ? 'bg-gray-100 text-gray-500' : ''}`} />
                </div>
              </div>
              {/* Rasm/fayl yuklash (laboratoriya topshirig'ida kerak emas) */}
              {assignType !== 'lab' && <div>
                <label className="text-xs text-gray-500 mb-1 block">Rasm yoki fayl (ixtiyoriy)</label>
                <input ref={assignImageRef} type="file" accept="image/*,application/pdf"
                  onChange={e => setAssignImage(e.target.files?.[0] || null)}
                  className="w-full text-xs text-gray-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-primary-50 file:text-primary-600 hover:file:bg-primary-100" />
                {assignImage && (
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-gray-500">{assignImage.name}</span>
                    <button onClick={() => { setAssignImage(null); if (assignImageRef.current) assignImageRef.current.value = '' }}
                      className="text-xs text-red-500">O'chirish</button>
                  </div>
                )}
              </div>}
              <div className="flex gap-2">
                <button onClick={() => { setShowNewAssignment(false); setAssignImage(null) }}
                  className="flex-1 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-100">Bekor</button>
                <button onClick={handleCreateAssignment} disabled={assignSaving || !assignTitle.trim()}
                  className="flex-1 py-2 rounded-lg bg-primary-500 text-white text-sm font-medium hover:bg-primary-600 disabled:opacity-40 flex items-center justify-center gap-1">
                  {assignSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Yuborish
                </button>
              </div>
            </div>
          )}

          {assignments.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-3">Hali topshiriq yo'q</p>
          ) : (
            <div className="space-y-3">
              {Object.entries(groupedAssignments).map(([date, items]) => (
                <div key={date}>
                  <p className="text-[11px] font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">{date}</p>
                  <div className="space-y-2">
                    {items.map(a => (
                      <div key={a.id} className="flex items-start justify-between p-2.5 rounded-lg border border-gray-100 bg-gray-50 hover:bg-white transition">
                        <button onClick={() => openAssignmentDetail(a)} className="flex-1 min-w-0 text-left">
                          <p className="text-sm font-medium text-gray-700 truncate">{a.title}</p>
                          {a.description && <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{a.description}</p>}
                          <p className="text-[10px] text-gray-400 mt-1 flex items-center gap-1.5 flex-wrap">
                            {a.lab_experiment && (
                              <span className="bg-cyan-100 text-cyan-700 px-1.5 py-0.5 rounded font-medium">🧪 Laboratoriya</span>
                            )}
                            <span>{joinParts([a.grade ? `${a.grade}-sinf` : '', displaySubject(a.subject)])}</span>
                          </p>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button onClick={() => openAssignmentDetail(a)} className="p-1 text-primary-500 hover:bg-primary-50 rounded" title="Natijalarni ko'rish">
                            <Eye className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDeleteAssignment(a.id)} className="p-1 text-gray-400 hover:text-red-500" title="O'chirish">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Statistika */}
        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Yuklanmoqda">
            <div className="grid grid-cols-2 gap-3">
              {[0, 1, 2, 3].map(i => <SkeletonBlock key={i} className="h-[72px]" />)}
            </div>
            <SkeletonBlock className="h-40" />
            <SkeletonBlock className="h-56" />
          </div>
        ) : (<>
        <div className="grid grid-cols-2 gap-3">
          <StatCard icon={Users} title="O'quvchilar" value={totalStudents} color="blue" />
          <StatCard icon={BookCheck} title="Bugun" value={`${globalStats?.today_submissions || 0} ta`} color="green" />
          <StatCard icon={TrendingUp} title="O'rtacha ball" value={`${avgScore}%`} color="yellow" />
          <StatCard icon={Clock} title="Jami tekshiruv" value={globalStats?.total_submissions || 0} color="purple" />
        </div>

        {/* Risk tahlili */}
        {riskData && (riskData.green?.length > 0 || riskData.yellow?.length > 0 || riskData.red?.length > 0) && (
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-gray-800">O'quvchilar tahlili</h2>
            {riskData.green?.length > 0 && (
              <div className="bg-success-50 rounded-xl p-4 border border-success-200">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-3 h-3 bg-success-500 rounded-full" />
                  <p className="text-sm font-semibold text-success-800">A'lochi ({riskData.green.length})</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {riskData.green.map(s => (
                    <Link key={s.telegram_id} to={`/teacher/student/${s.telegram_id}`}
                      className="bg-white px-3 py-1.5 rounded-lg text-xs hover:shadow transition">
                      <span className="font-medium text-gray-700">{s.name}</span>
                      <span className="text-success-600 ml-1 font-bold">{s.avg_score}%</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {riskData.yellow?.length > 0 && (
              <div className="bg-accent-50 rounded-xl p-4 border border-accent-200">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-3 h-3 bg-accent-500 rounded-full" />
                  <p className="text-sm font-semibold text-accent-800">O'rtacha ({riskData.yellow.length})</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {riskData.yellow.map(s => (
                    <Link key={s.telegram_id} to={`/teacher/student/${s.telegram_id}`}
                      className="bg-white px-3 py-1.5 rounded-lg text-xs hover:shadow transition">
                      <span className="font-medium text-gray-700">{s.name}</span>
                      <span className="text-accent-600 ml-1 font-bold">{s.avg_score}%</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {riskData.red?.length > 0 && (
              <div className="bg-danger-50 rounded-xl p-4 border border-danger-200">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-3 h-3 bg-danger-500 rounded-full" />
                  <p className="text-sm font-semibold text-danger-800">Yordam kerak ({riskData.red.length})</p>
                </div>
                <div className="space-y-2">
                  {riskData.red.map(s => (
                    <Link key={s.telegram_id} to={`/teacher/student/${s.telegram_id}`}
                      className="flex items-center justify-between bg-white px-3 py-2 rounded-lg hover:shadow transition">
                      <span className="text-sm font-medium text-gray-700">{s.name}</span>
                      <span className="text-sm font-bold text-danger-500">{s.avg_score}%</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* O'quvchilar ro'yxati (faqat real) */}
        <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
          <h2 className="text-base font-semibold text-gray-800 mb-3">O'quvchilar ({totalStudents})</h2>
          {students.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">Hali o'quvchi ro'yxatdan o'tmagan</p>
          ) : (
            <div className="space-y-2">
              {sortedStudents.map(s => (
                <Link key={s.id} to={`/teacher/student/${s.telegram_id}`}
                  className="flex items-center justify-between p-2.5 rounded-lg border border-gray-100 hover:bg-blue-50/30 transition block">
                  <div className="flex items-center gap-2">
                    <img src={s.gender === 'female' ? '/avatars/girl.jpg' : '/avatars/boy.jpg'}
                      alt="" className="w-8 h-8 rounded-full object-cover" />
                    <div>
                      <p className="text-sm font-medium text-gray-700">{s.full_name}</p>
                      <p className="text-[10px] text-gray-400">
                        {joinParts([s.grade ? `${s.grade}-sinf` : '', displaySubject(s.subject), `${s.submission_count || 0} tekshiruv`])}
                      </p>
                    </div>
                  </div>
                  <span className={`text-sm font-bold ${
                    (s.avg_score || 0) >= 80 ? 'text-success-500' : (s.avg_score || 0) >= 60 ? 'text-accent-500' : 'text-danger-500'
                  }`}>{s.avg_score || 0}%</span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Oxirgi tekshiruvlar */}
        {recentSubs.length > 0 && (
          <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
            <h2 className="text-base font-semibold text-gray-800 mb-3">Oxirgi tekshiruvlar</h2>
            <div className="space-y-2">
              {recentSubs.map(sub => (
                <div key={sub.id} className="flex items-center justify-between py-2.5 border-b border-gray-50 last:border-0">
                  <div className="flex items-center gap-2">
                    <img src={sub.student_gender === 'female' ? '/avatars/girl.jpg' : '/avatars/boy.jpg'}
                      alt="" className="w-7 h-7 rounded-full object-cover" />
                    <div>
                      <p className="text-sm font-medium text-gray-700">{sub.student_name}</p>
                      <p className="text-xs text-gray-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {new Date(sub.created_at).toLocaleString('uz')}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className={`text-base font-bold ${
                      sub.score >= 80 ? 'text-success-500' : sub.score >= 60 ? 'text-accent-500' : 'text-danger-500'
                    }`}>{sub.score}%</span>
                    <p className="text-xs text-gray-400">{sub.correct_count}/{sub.total_problems}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Mavzu xatolari */}
        {topicErrors.length > 0 && (
          <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
            <h2 className="text-base font-semibold text-gray-800 mb-3">Mavzu bo'yicha xatolar</h2>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={topicErrors} margin={{ top: 4, right: 4, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="topic" interval={0} angle={-30} textAnchor="end" height={64}
                  tick={{ fontSize: 10 }} tickFormatter={shortTick} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} name="Xatolar" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
        </>)}
      </div>
      {showExitRating && <RatingModal onClose={() => { setShowExitRating(false); doExit() }} />}
    </div>
    </PullToRefresh>
  )
}
