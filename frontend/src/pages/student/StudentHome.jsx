import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Camera, LogOut, AlertCircle, RotateCcw, UserCheck, X, ClipboardList, ArrowLeft, ChevronDown, ChevronUp, Image as ImageIcon, MessageCircle } from 'lucide-react'
import { browserLogout, isBrowserMode } from '../../utils/session'
import { getQuoteByScore, getDailyQuote, getRandomErrorMotivation } from '../../data/quotes'
import { displaySubject, lookupSubject } from '../../components/subject'
import { GRADE_SUBJECTS } from '../../data/gradeSubjects'
import RiskDashboard from '../../components/RiskDashboard'
import AiChat from '../../components/AiChat'
import RatingModal from '../../components/RatingModal'
import PullToRefresh from '../../components/PullToRefresh'

// Fan ranglari va ikonkalari (asl ranglar; glass UI'da yumshoq fon sifatida)
const SUBJECT_STYLES = {
  'Matematika':      { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', icon: '🔢', badge: 'bg-blue-500' },
  'Algebra':         { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', icon: '📐', badge: 'bg-blue-500' },
  'Geometriya':      { bg: 'bg-indigo-50', border: 'border-indigo-200', text: 'text-indigo-700', icon: '📏', badge: 'bg-indigo-500' },
  'Ona tili':        { bg: 'bg-green-50', border: 'border-green-200', text: 'text-green-700', icon: '📖', badge: 'bg-green-500' },
  'Adabiyot':        { bg: 'bg-pink-50', border: 'border-pink-200', text: 'text-pink-700', icon: '📚', badge: 'bg-pink-500' },
  'Ingliz tili':     { bg: 'bg-purple-50', border: 'border-purple-200', text: 'text-purple-700', icon: '🇬🇧', badge: 'bg-purple-500' },
  'Fizika':          { bg: 'bg-orange-50', border: 'border-orange-200', text: 'text-orange-700', icon: '⚡', badge: 'bg-orange-500' },
  'Kimyo':           { bg: 'bg-rose-50', border: 'border-rose-200', text: 'text-rose-700', icon: '🧪', badge: 'bg-rose-500' },
  'Biologiya':       { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700', icon: '🌿', badge: 'bg-emerald-500' },
  'Informatika':     { bg: 'bg-cyan-50', border: 'border-cyan-200', text: 'text-cyan-700', icon: '💻', badge: 'bg-cyan-500' },
  'Tabiatshunoslik': { bg: 'bg-teal-50', border: 'border-teal-200', text: 'text-teal-700', icon: '🌍', badge: 'bg-teal-500' },
  'Geografiya':      { bg: 'bg-sky-50', border: 'border-sky-200', text: 'text-sky-700', icon: '🗺️', badge: 'bg-sky-500' },
  'Tarix':           { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700', icon: '🏛️', badge: 'bg-amber-500' },
}

// Subjects come back lowercase from the API ("matematika") — look up case-insensitively
const getSubjectStyle = (subject) => lookupSubject(SUBJECT_STYLES, subject) || { bg: 'bg-gray-50', border: 'border-gray-200', text: 'text-gray-700', icon: '📚', badge: 'bg-gray-500' }

// Fan uchun maxsus ko'rsatma (kamera bo'limida ko'rinadi)
const SUBJECT_HINTS = {
  'Matematika':      'Masalangizni to\'liq yechib, daftarni suratga oling',
  'Algebra':         'Tenglamani to\'liq yechib, barcha qadamlar bilan suratga oling',
  'Geometriya':      'Chizma va hisoblashlarni birga suratga oling',
  'Fizika':          'Formulalar va hisoblashni suratga oling',
  'Kimyo':           'Reaksiya tenglamasi va hisoblashni suratga oling',
  'Biologiya':       'Javob yoki tasnifni suratga oling — AI tekshiradi',
  'Ona tili':        'Insho yoki mashqni suratga oling — AI imlo, tinish va grammatikani tekshiradi',
  'Adabiyot':        'Asar tahlili yoki insho — AI badiiy vositalarni tahlil qiladi',
  'Ingliz tili':     "Grammatik mashq yoki insho — AI grammatika va so'z boyligini tekshiradi",
  'Tabiatshunoslik': 'Tabiat haqidagi javoblaringizni suratga oling',
  'Geografiya':      'Xarita, joylashuv yoki tahlil — suratga oling',
  'Tarix':           'Sana, voqea yoki insho — AI tahlil qiladi',
  'Informatika':     'Algoritm, kod yoki javobni suratga oling',
}

// Abort the check if the backend hasn't answered in this time (real checks take 15-40s)
const CHECK_TIMEOUT_MS = 60000
const MAX_IMAGE_SIDE = 2000

// Gallery photos can be 10+ MB: re-encode to JPEG (max 2000px side) so uploads stay fast
// and under the backend's 10MB limit. Falls back to the original file if decoding fails (e.g. HEIC).
async function prepareImage(file) {
  try {
    const url = URL.createObjectURL(file)
    try {
      const img = await new Promise((resolve, reject) => {
        const im = new Image()
        im.onload = () => resolve(im)
        im.onerror = reject
        im.src = url
      })
      const w = img.naturalWidth
      const h = img.naturalHeight
      if (!w || !h) return file
      const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(w, h))
      if (scale === 1 && file.type === 'image/jpeg' && file.size < 3 * 1024 * 1024) return file
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.85))
      return blob || file
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    return file
  }
}

// Half-credit problem (right method, small arithmetic slip)
const isPartial = (p) => !p.is_correct && Number(p.score) > 0 && Number(p.score) < 1

// Backend sometimes returns raw exception text ("Xatolik: ...") — don't show that to a child
const friendlyServerMessage = (msg) => {
  if (!msg || typeof msg !== 'string' || msg.startsWith('Xatolik:')) {
    return "Tekshirishda xatolik yuz berdi. Birozdan so'ng qayta urinib ko'ring."
  }
  return msg
}

export default function StudentHome() {
  const navigate = useNavigate()
  const name = localStorage.getItem('studentName') || "O'quvchi"
  const grade = Number(localStorage.getItem('studentGrade')) || 7
  const telegramId = localStorage.getItem('telegramId')

  const dailyQuote = getDailyQuote()

  // Fan tanlash
  const [selectedSubject, setSelectedSubject] = useState(null)
  const subjects = GRADE_SUBJECTS[grade] || []

  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [processingTime, setProcessingTime] = useState(0)
  const [analysis, setAnalysis] = useState(null)
  const [lastSubmissionId, setLastSubmissionId] = useState(null)
  const [showRating, setShowRating] = useState(false)
  const [assignments, setAssignments] = useState([])
  const [labAttempts, setLabAttempts] = useState([])
  const [activeAssignment, setActiveAssignment] = useState(null)  // Bajarish rejimi: tanlangan topshiriq
  const [recentSubs, setRecentSubs] = useState([])
  const [gamification, setGamification] = useState(null)   // server XP/level/badges for the last check
  const [capturedUrl, setCapturedUrl] = useState(null)     // preview URL of the submitted photo
  const [showPhoto, setShowPhoto] = useState(false)
  const [elapsed, setElapsed] = useState(0)                // seconds since the check started
  const [errorRetryable, setErrorRetryable] = useState(false)
  const [openProblems, setOpenProblems] = useState({})     // problem index -> expanded (overrides default)
  const [chatTarget, setChatTarget] = useState(null)       // { number, label, seed, nonce } for "AI'dan so'rash"

  // Abort controller for fetch cleanup
  const abortControllerRef = useRef(null)
  const timeoutRef = useRef(null)
  const timedOutRef = useRef(false)
  const lastImageRef = useRef(null)      // last submitted image, for "Qayta urinish"
  const chatRef = useRef(null)
  const galleryInputRef = useRef(null)
  const captureInputRef = useRef(null)
  // Ref copy of activeAssignment so async submit code never reads a stale value
  const activeAssignmentRef = useRef(null)
  useEffect(() => { activeAssignmentRef.current = activeAssignment }, [activeAssignment])

  // Fan o'zgarganda state tozalash.
  // activeAssignment is NOT cleared here: "Bajarish" sets it together with the subject,
  // and clearing it here meant assignment_id was never sent. It is cleared on return to the grid.
  useEffect(() => {
    abortControllerRef.current?.abort()
    setResult(null)
    setError(null)
    setChecking(false)
    setChatTarget(null)
    if (!selectedSubject) setActiveAssignment(null)
  }, [selectedSubject])

  // Elapsed-seconds counter while checking
  useEffect(() => {
    if (!checking) return
    const started = Date.now()
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => clearInterval(t)
  }, [checking])

  // Free the previous photo preview URL when it changes / on unmount
  useEffect(() => () => { if (capturedUrl) URL.revokeObjectURL(capturedUrl) }, [capturedUrl])

  // Topshiriqlarni yuklash
  useEffect(() => {
    if (!telegramId || telegramId === '0') return
    fetch(`/api/assignments/student?telegram_id=${telegramId}`)
      .then(r => r.json()).then(data => { if (Array.isArray(data)) setAssignments(data) }).catch(() => {})
    // Virtual laboratoriya urinishlari — lab topshiriqlarining holati shu yerdan olinadi
    fetch(`/api/lab/attempts/student?telegram_id=${telegramId}`)
      .then(r => (r.ok ? r.json() : [])).then(data => { if (Array.isArray(data)) setLabAttempts(data) }).catch(() => {})
  }, [telegramId])

  // assignment_id -> best lab attempt (highest score, then fewer mistakes, then faster)
  const labBestByAssignment = useMemo(() => {
    const map = {}
    for (const at of labAttempts) {
      if (!at.assignment_id) continue
      const cur = map[at.assignment_id]
      if (!cur
        || at.score > cur.score
        || (at.score === cur.score && (at.mistakes < cur.mistakes
          || (at.mistakes === cur.mistakes && at.duration_sec < cur.duration_sec)))) {
        map[at.assignment_id] = at
      }
    }
    return map
  }, [labAttempts])

  // Lab assignments are done once a lab attempt exists; normal ones use the local "done_" flag
  const isAssignmentDone = (a) => (a.lab_experiment ? !!labBestByAssignment[a.id] : !!localStorage.getItem(`done_${a.id}`))
  const openLabAssignment = (a) => navigate(`/lab/${a.lab_experiment}?assignment=${a.id}`)

  // Bilim tahlilini yuklash
  useEffect(() => {
    if (!telegramId || telegramId === '0') return
    fetch(`/api/analysis/student/${telegramId}`)
      .then(r => r.json())
      .then(data => { if (data.total_submissions > 0) setAnalysis(data) })
      .catch(() => {})
  }, [telegramId, result])

  // So'nggi tekshiruvlarni yuklash
  useEffect(() => {
    if (!telegramId || telegramId === '0') return
    const userId = localStorage.getItem('userId')
    // include_images=false: the list never shows photos, skip the heavy base64 payload
    const url = `/api/users/student/${telegramId}/submissions?include_images=false${userId ? `&user_id=${userId}` : ''}`
    fetch(url)
      .then(r => r.json())
      .then(data => { if (Array.isArray(data?.submissions)) setRecentSubs(data.submissions) })
      .catch(() => {})
  }, [telegramId, result])

  // Kamera state
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)

  // Ota-ona tasdiqlash
  const [parentRequest, setParentRequest] = useState(null)
  const [confirmingParent, setConfirmingParent] = useState(false)

  useEffect(() => {
    if (!telegramId || telegramId === '0') return
    fetch(`/api/users/pending-parent?telegram_id=${telegramId}`)
      .then(r => r.json())
      .then(data => { if (data.has_pending) setParentRequest(data) })
      .catch(() => {})
  }, [telegramId])

  const handleParentConfirm = async (confirm) => {
    setConfirmingParent(true)
    try {
      await fetch('/api/users/confirm-parent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ child_telegram_id: Number(telegramId), confirm }),
      })
      setParentRequest(null)
    } catch (err) {}
    setConfirmingParent(false)
  }

  // Ortga qaytish — browser back button
  useEffect(() => {
    if (isBrowserMode()) {
      // Brauzer: logged-in user must not be thrown to the role picker.
      // Only while a subject view is open do we add one history entry, so Back closes
      // the camera / returns to the subject grid. On the grid, Back works normally.
      if (!selectedSubject) return
      window.history.pushState({ tekshirSubject: true }, '', window.location.href)
      const onPop = () => {
        if (streamRef.current) {
          closeCamera()
          window.history.pushState({ tekshirSubject: true }, '', window.location.href)
        } else {
          setSelectedSubject(null)
        }
      }
      window.addEventListener('popstate', onPop)
      return () => window.removeEventListener('popstate', onPop)
    }
    window.history.pushState(null, '', window.location.href)
    const handlePopState = () => {
      if (selectedSubject) {
        setSelectedSubject(null)
        window.history.pushState(null, '', window.location.href)
      } else {
        // Fan gridda — chiqishdan oldin rating
        if (localStorage.getItem('hasSubmittedBefore')) {
          setPendingExit(true)
          setShowRating(true)
          window.history.pushState(null, '', window.location.href)
        } else {
          sessionStorage.setItem('showRoleMenu', 'true')
          window.location.href = '/'
        }
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [selectedSubject])

  // Telegram BackButton
  useEffect(() => {
    const tg = window.Telegram?.WebApp
    if (tg?.BackButton) {
      tg.BackButton.show()
      const handler = () => {
        if (selectedSubject) {
          setSelectedSubject(null)
        } else if (localStorage.getItem('hasSubmittedBefore')) {
          setPendingExit(true)
          setShowRating(true)
        } else {
          sessionStorage.setItem('showRoleMenu', 'true')
          window.location.href = '/'
        }
      }
      tg.BackButton.onClick(handler)
      return () => { tg.BackButton.offClick(handler) }
    }
  }, [selectedSubject])

  // Component unmount cleanup
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
      clearTimeout(timeoutRef.current)
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop())
      }
    }
  }, [])

  // Kamera ochish
  const openCamera = useCallback(async () => {
    setCameraError('')
    try {
      if (navigator.permissions) {
        try {
          const perm = await navigator.permissions.query({ name: 'camera' })
          if (perm.state === 'denied') {
            setCameraError("Kamera ruxsati berilmagan. Pastdagi «Galereyadan yuklash» tugmasi orqali rasm yuklang yoki brauzer sozlamalaridan ruxsat bering.")
            return
          }
        } catch {}
      }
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
      setCameraError("Kamera ochilmadi. Pastdagi «Galereyadan yuklash» yoki «Telefon kamerasi» tugmasidan foydalaning.")
    }
  }, [])

  // Kamera yopish
  const closeCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
    setCameraOpen(false)
  }, [])

  // Rasmni AI tekshiruviga yuborish — kamera, galereya va "Qayta urinish" uchun yagona yo'l
  const submitImage = async (blob) => {
    if (!blob) return
    lastImageRef.current = blob
    setCapturedUrl(URL.createObjectURL(blob))
    setShowPhoto(false)
    setChecking(true)
    setResult(null)
    setError(null)
    setGamification(null)
    setLastSubmissionId(null)
    setOpenProblems({})
    setChatTarget(null)
    setElapsed(0)

    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller
    timedOutRef.current = false
    clearTimeout(timeoutRef.current)
    timeoutRef.current = setTimeout(() => {
      timedOutRef.current = true
      controller.abort()
    }, CHECK_TIMEOUT_MS)

    const assignment = activeAssignmentRef.current

    try {
      const formData = new FormData()
      const fileName = blob.type === 'image/jpeg' ? 'photo.jpg' : (blob.name || 'photo.jpg')
      formData.append('image', blob, fileName)
      formData.append('subject', (selectedSubject || 'matematika').toLowerCase())
      formData.append('grade', grade)
      formData.append('telegram_id', telegramId || localStorage.getItem('telegramId') || '0')
      // Agar topshiriq kontekstida bo'lsa — assignment_id ham yuboramiz
      if (assignment?.id) {
        formData.append('assignment_id', assignment.id)
      }

      const response = await fetch('/api/check/homework', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      })

      let data = null
      try { data = await response.json() } catch { data = null }
      if (!data) {
        setErrorRetryable(true)
        setError("Server javobini o'qib bo'lmadi. Birozdan so'ng qayta urinib ko'ring.")
        return
      }
      setProcessingTime(data.processing_ms || 0)

      if (data.success && data.result) {
        setResult(data.result)
        setLastSubmissionId(data.submission_id || null)
        setGamification(data.gamification || null)
        // Foydalanuvchi kamida 1 ta tekshiruv qilganini belgilash (chiqishda feedback uchun)
        localStorage.setItem('hasSubmittedBefore', '1')
        // Agar topshiriq kontekstida edi — "bajarildi" deb belgilash
        if (assignment?.id) {
          localStorage.setItem(`done_${assignment.id}`, '1')
        }
      } else if (data.not_homework) {
        setErrorRetryable(false)
        setError(data.message || "Rasmda uy vazifasi topilmadi. Daftar sahifasini to'liq va aniq suratga oling.")
      } else if (data.ocr_error) {
        setErrorRetryable(false)
        setError(data.message || "Rasmdagi yozuvni o'qib bo'lmadi. Daftarni yorug' joyda, tekis qilib qayta suratga oling.")
      } else {
        setErrorRetryable(true)
        setError(friendlyServerMessage(data.message || data.error_message))
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        // Timeout — show an error; a user-initiated cancel / navigation stays silent
        if (timedOutRef.current) {
          setErrorRetryable(true)
          setError("Tekshirish odatdagidan uzoq cho'zildi. Internet aloqasini tekshirib, qayta urinib ko'ring.")
        }
      } else {
        setErrorRetryable(true)
        setError("Server bilan aloqa yo'q. Internetni tekshirib, qayta urinib ko'ring.")
      }
    } finally {
      clearTimeout(timeoutRef.current)
      if (abortControllerRef.current === controller) setChecking(false)
    }
  }

  // Suratga olish (in-app camera)
  const takePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return
    const video = videoRef.current
    const canvas = canvasRef.current
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0)
    closeCamera()
    canvas.toBlob((blob) => submitImage(blob), 'image/jpeg', 0.85)
  }

  // Galereya / telefon kamerasi (<input type="file">) — kamera ruxsati bo'lmasa ham ishlaydi
  const handleFilePicked = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // let the same file be picked again
    if (!file) return
    if (file.type && !file.type.startsWith('image/')) {
      setCameraError("Faqat rasm faylini tanlang (JPG yoki PNG).")
      return
    }
    setCameraError('')
    const prepared = await prepareImage(file)
    submitImage(prepared)
  }

  const retryCheck = () => {
    if (lastImageRef.current) submitImage(lastImageRef.current)
    else resetUpload()
  }

  const cancelCheck = () => {
    abortControllerRef.current?.abort()
  }

  // "AI'dan so'rash" — open the AI chat about one specific wrong problem
  const askAiAboutProblem = (p, label) => {
    const num = Number(p.number)
    const text = (p.problem_text || '').slice(0, 200)
    setChatTarget({
      number: Number.isInteger(num) ? num : null,
      label,
      seed: `${label}${text ? ` («${text}»)` : ''}: qayerda xato qildim? Tushuntirib bering.`,
      nonce: Date.now(),
    })
    setTimeout(() => chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
  }

  const resetUpload = () => {
    setResult(null)
    setError(null)
    setOpenProblems({})
    setChatTarget(null)
    setActiveAssignment(null)
  }

  // Chiqish harakati — agar foydalanuvchi tekshiruv qilgan bo'lsa, rating modalni ko'rsat
  const [pendingExit, setPendingExit] = useState(false)

  const doExit = () => {
    sessionStorage.setItem('showRoleMenu', 'true')
    window.location.href = '/'
  }

  const handleLogout = () => {
    if (browserLogout()) return
    if (localStorage.getItem('hasSubmittedBefore')) {
      setPendingExit(true)
      setShowRating(true)
    } else {
      doExit()
    }
  }

  const handleBackToSubjects = () => {
    // Browser mode: pop the history entry we pushed, the popstate handler closes the view
    if (isBrowserMode() && window.history.state?.tekshirSubject) {
      window.history.back()
      return
    }
    resetUpload()
    setSelectedSubject(null)
  }

  const scorePercent = result?.score_percentage || 0
  const totalProblems = result?.total_problems || 0
  const correctCount = result?.correct_count || 0

  const getEmoji = (score) => {
    if (score >= 90) return '🏆'
    if (score >= 70) return '👍'
    if (score >= 50) return '💪'
    return '📚'
  }

  const getStatus = (score) => {
    if (score >= 90) return 'Ajoyib!'
    if (score >= 70) return 'Yaxshi!'
    if (score >= 50) return "O'rtacha"
    return "Ko'proq mashq kerak"
  }

  // Kamera fullscreen
  if (cameraOpen) {
    return (
      <div className="fixed inset-0 bg-black z-50 flex flex-col">
        <video ref={videoRef} autoPlay playsInline muted className="flex-1 object-cover" />
        <canvas ref={canvasRef} className="hidden" />
        <div className="absolute top-4 right-4">
          <button onClick={closeCamera} className="bg-black/50 text-white p-3 rounded-full" aria-label="Kamerani yopish">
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

  // === FAN TANLANGAN — TEKSHIRISH KO'RINISHI ===
  if (selectedSubject) {
    const serverXp = Number(gamification?.xp_earned) || 0

    // Shu fanga tegishli topshiriqlar
    const subjectAssignments = assignments.filter(a =>
      a.subject?.toLowerCase() === selectedSubject.toLowerCase()
    )

    return (
      <div className="min-h-screen app-bg">
        {/* Header */}
        <div className="glass-nav sticky top-0 z-20 px-4 py-2 border-t-4 border-t-success-500">
          <div className="max-w-lg mx-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <button onClick={handleBackToSubjects} className="icon-btn -ml-2 text-success-600" aria-label="Fanlarga qaytish">
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <h1 className="text-lg font-bold text-gray-900 truncate">{selectedSubject}</h1>
                  <p className="text-xs text-gray-500 truncate">{name} · {grade}-sinf</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link to="/student/profile">
                  <img src={localStorage.getItem('studentGender') === 'female' ? '/avatars/girl.jpg' : '/avatars/boy.jpg'}
                    alt="Profil" className="w-9 h-9 rounded-full object-cover ring-2 ring-white shadow-sm" />
                </Link>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-lg mx-auto p-4 space-y-4">

          {/* Topshiriqlar shu fan uchun */}
          {subjectAssignments.length > 0 && (
            <div className="glass-card rounded-2xl p-4 border-2 border-amber-200">
              <div className="flex items-center gap-2 mb-3">
                <div className="relative">
                  <ClipboardList className="w-5 h-5 text-amber-500" />
                  <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-red-500 rounded-full" />
                </div>
                <h2 className="text-base font-semibold text-gray-800">Topshiriqlar</h2>
                <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full font-bold">{subjectAssignments.length} yangi</span>
              </div>
              <div className="space-y-2">
                {subjectAssignments.map(a => {
                  const isDone = isAssignmentDone(a)
                  const labBest = a.lab_experiment ? labBestByAssignment[a.id] : null
                  return (
                    <div key={a.id} className={`p-3 rounded-xl border ${isDone ? 'bg-success-50 border-success-200' : 'bg-amber-50 border-amber-200'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            {!isDone && <AlertCircle className="w-4 h-4 text-red-500 flex-shrink-0" />}
                            {isDone && <span className="text-sm">✅</span>}
                            <p className={`text-sm font-medium ${isDone ? 'text-success-700 line-through' : 'text-gray-800'}`}>{a.title}</p>
                          </div>
                          {a.lab_experiment && (
                            <p className="text-[10px] mt-1 ml-6">
                              <span className="bg-primary-50 text-primary-700 px-1.5 py-0.5 rounded font-medium">🧪 Laboratoriya</span>
                              {labBest && <span className="text-success-700 font-semibold ml-2">Baho: {labBest.score}</span>}
                            </p>
                          )}
                          {a.description && <p className="text-xs text-gray-500 mt-1 ml-6">{a.description}</p>}
                          {a.image_url && (
                            <img src={a.image_url} alt="Topshiriq" className="mt-2 ml-6 rounded-lg max-h-40 object-contain border border-gray-200" />
                          )}
                          <div className="flex items-center gap-3 mt-2 ml-6 text-[10px] text-gray-400">
                            <span>{a.teacher_name}</span>
                            <span>{new Date(a.created_at).toLocaleDateString('uz')}</span>
                          </div>
                          {a.due_date && (
                            <p className="text-xs text-red-500 mt-1 ml-6 font-medium">Muddat: {new Date(a.due_date).toLocaleDateString('uz')}</p>
                          )}
                        </div>
                        {a.lab_experiment ? (
                          <button onClick={() => openLabAssignment(a)}
                            className={`text-xs px-3 min-h-[44px] rounded-xl font-semibold whitespace-nowrap flex-shrink-0 ${isDone ? 'btn-secondary' : 'bg-primary-600 text-white hover:bg-primary-700'}`}>
                            {isDone ? '🔁 Qayta bajarish' : '🧪 Laboratoriyada bajarish'}
                          </button>
                        ) : !isDone && (
                          <div className="flex flex-col gap-1 flex-shrink-0">
                            <button onClick={() => {
                                activeAssignmentRef.current = a
                                setActiveAssignment(a)
                                openCamera()
                              }}
                              className="text-xs bg-primary-600 text-white hover:bg-primary-700 px-3 min-h-[44px] rounded-xl font-semibold whitespace-nowrap">
                              📸 Bajarish
                            </button>
                            <button onClick={() => { localStorage.setItem(`done_${a.id}`, '1'); setAssignments([...assignments]) }}
                              className="text-xs bg-success-50 text-success-600 border border-success-400 px-3 min-h-[44px] rounded-xl font-semibold hover:bg-success-100">
                              ✓ Belgilash
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* KAMERA OCHISH */}
          {!result && !error && !checking && (
            <div className="glass-card rounded-2xl p-6 text-center">
              {activeAssignment && (
                <div className="bg-primary-50 border border-primary-200 rounded-xl p-3 mb-4 text-left">
                  <p className="text-xs text-primary-600 font-medium">📋 Topshiriq: {activeAssignment.title}</p>
                  {activeAssignment.description && <p className="text-xs text-gray-600 mt-1">{activeAssignment.description}</p>}
                </div>
              )}
              <div className="w-16 h-16 bg-success-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Camera className="w-8 h-8 text-success-500" />
              </div>
              <h2 className="text-lg font-semibold text-gray-800 mb-2">Vazifani tekshirish</h2>
              <p className="text-sm text-gray-500 mb-3">{lookupSubject(SUBJECT_HINTS, selectedSubject) || 'Daftaringizni suratga olib yuboring'}</p>
              {cameraError && (
                <p className="text-xs text-danger-500 mb-3">{cameraError}</p>
              )}
              <div className="flex flex-col gap-2 max-w-xs mx-auto">
                {cameraError ? (
                  // In-app camera failed (permission / Telegram WebView) — use the phone's native camera
                  <button onClick={() => captureInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-2 bg-success-500 text-white px-6 py-3.5 rounded-xl font-semibold hover:bg-success-600 transition active:scale-95">
                    <Camera className="w-5 h-5" />
                    Telefon kamerasi bilan olish
                  </button>
                ) : (
                  <button onClick={openCamera}
                    className="inline-flex items-center justify-center gap-2 bg-success-500 text-white px-6 py-3.5 rounded-xl font-semibold hover:bg-success-600 transition active:scale-95">
                    <Camera className="w-5 h-5" />
                    Suratga olish
                  </button>
                )}
                <button onClick={() => galleryInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] bg-white/80 border border-success-400 text-success-600 px-6 py-3 rounded-xl font-semibold hover:bg-success-50 transition active:scale-95">
                  <ImageIcon className="w-5 h-5" />
                  Galereyadan yuklash
                </button>
              </div>
            </div>
          )}

          {/* Hidden file inputs: gallery + native camera capture (work without camera permission) */}
          <input ref={galleryInputRef} type="file" accept="image/*" className="hidden" onChange={handleFilePicked} />
          <input ref={captureInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFilePicked} />

          {/* TEKSHIRILMOQDA */}
          {checking && (() => {
            const stage = elapsed < 8 ? 0 : elapsed < 25 ? 1 : 2
            const stages = ["Rasm o'qilmoqda…", 'Masalalar tekshirilmoqda…', 'Natija tayyorlanmoqda…']
            return (
              <div className="glass-card rounded-2xl p-6 text-center">
                {capturedUrl && (
                  <img src={capturedUrl} alt="Yuborilgan rasm"
                    className="h-28 mx-auto mb-4 rounded-lg object-contain border border-gray-200 bg-gray-50 opacity-90" />
                )}
                <div className="animate-spin rounded-full h-12 w-12 border-4 border-success-100 border-t-success-500 mx-auto mb-4"></div>
                <p className="text-lg font-semibold text-gray-700" aria-live="polite">{stages[stage]}</p>
                <div className="flex justify-center gap-1.5 mt-3">
                  {stages.map((_, i) => (
                    <span key={i} className={`h-1.5 w-8 rounded-full transition-colors ${i <= stage ? 'bg-success-500' : 'bg-gray-200'}`} />
                  ))}
                </div>
                <p className="text-sm text-gray-400 mt-3">{elapsed} soniya · odatda 15–40 soniya davom etadi</p>
                <button onClick={cancelCheck} className="mt-4 text-sm text-gray-500 hover:text-gray-700 underline-offset-2 hover:underline">
                  Bekor qilish
                </button>
              </div>
            )
          })()}

          {/* XATO */}
          {error && (() => {
            const motivation = getRandomErrorMotivation()
            return (
              <div className="glass-card rounded-2xl p-6 border border-danger-200">
                <div className="flex items-center gap-3 mb-3">
                  <AlertCircle className="w-8 h-8 text-danger-500 flex-shrink-0" />
                  <div>
                    <p className="font-semibold text-gray-800">Tekshirib bo'lmadi</p>
                    <p className="text-sm text-gray-600 mt-1">{error}</p>
                  </div>
                </div>
                <div className="bg-accent-50 rounded-lg p-3 mb-3">
                  <p className="text-xs text-accent-600 italic">"{motivation.text}"</p>
                  {motivation.author && <p className="text-[10px] text-accent-500 mt-0.5">— {motivation.author}</p>}
                </div>
                {errorRetryable && lastImageRef.current ? (
                  <div className="space-y-2">
                    <button onClick={retryCheck}
                      className="w-full flex items-center justify-center gap-2 bg-success-500 text-white py-3 rounded-xl font-semibold hover:bg-success-600 transition">
                      <RotateCcw className="w-4 h-4" /> Qayta urinish
                    </button>
                    <button onClick={resetUpload}
                      className="btn-secondary w-full rounded-xl">
                      <Camera className="w-4 h-4" /> Boshqa rasm yuklash
                    </button>
                  </div>
                ) : (
                  <button onClick={resetUpload}
                    className="btn-secondary w-full rounded-xl">
                    <RotateCcw className="w-4 h-4" /> Qayta suratga olish
                  </button>
                )}
              </div>
            )
          })()}

          {/* NATIJA */}
          {result && (() => {
            const quote = getQuoteByScore(scorePercent)
            return (
            <div className="glass-card rounded-2xl p-5">
              <div className={`flex items-center gap-4 mb-4 ${capturedUrl ? '' : 'justify-center text-center'}`}>
                {capturedUrl && (
                  <button onClick={() => setShowPhoto(v => !v)}
                    className="flex-shrink-0 w-20 h-24 rounded-xl overflow-hidden border border-gray-200 bg-gray-50"
                    aria-label={showPhoto ? 'Rasmni yashirish' : "Rasmni kattalashtirish"}>
                    <img src={capturedUrl} alt="Yuborilgan daftar" className="w-full h-full object-cover" />
                  </button>
                )}
                <div className={capturedUrl ? 'flex-1 min-w-0' : ''}>
                  <span className="text-4xl">{getEmoji(scorePercent)}</span>
                  <h2 className="text-xl font-bold text-gray-800 mt-1">{getStatus(scorePercent)}</h2>
                  {serverXp > 0 && <p className="text-sm text-success-600 font-medium mt-0.5">+{serverXp} ball</p>}
                  {gamification?.new_level && <p className="text-xs text-purple-600 font-medium mt-0.5">🎉 Yangi darajaga chiqdingiz!</p>}
                  {Number(gamification?.streak) > 1 && <p className="text-xs text-orange-600 mt-0.5">🔥 {gamification.streak} kun ketma-ket</p>}
                </div>
              </div>

              {showPhoto && capturedUrl && (
                <img src={capturedUrl} alt="Yuborilgan daftar"
                  className="w-full max-h-[70vh] object-contain rounded-xl border border-gray-200 bg-gray-50 mb-4" />
              )}

              {Array.isArray(gamification?.new_badges) && gamification.new_badges.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-4">
                  {gamification.new_badges.map((b, i) => (
                    <span key={i} className="text-xs bg-purple-50 text-purple-700 border border-purple-100 px-2 py-1 rounded-full font-medium">
                      {typeof b === 'string' ? `🏅 ${b}` : `${b.emoji || '🏅'} ${b.name || ''}`}
                    </span>
                  ))}
                </div>
              )}

              {(() => {
                const problems = Array.isArray(result.problems) ? result.problems : []
                const partialCount = Number(result.partial_count) || problems.filter(isPartial).length
                return (
                  <>
                    <div className="grid grid-cols-3 gap-2 mb-4">
                      <div className="bg-success-50 rounded-xl p-3 text-center">
                        <p className="text-2xl font-bold text-success-600 tabular-nums">{scorePercent}%</p>
                        <p className="text-[10px] text-gray-500">Ball</p>
                      </div>
                      <div className="bg-primary-50 rounded-xl p-3 text-center">
                        <p className="text-2xl font-bold text-primary-600 tabular-nums">{correctCount}/{totalProblems}</p>
                        <p className="text-[10px] text-gray-500">
                          To'g'ri{partialCount > 0 ? ` · ${partialCount} ta ½` : ''}
                        </p>
                      </div>
                      <div className="bg-accent-50 rounded-xl p-3 text-center">
                        <p className="text-2xl font-bold text-accent-600 tabular-nums">{(processingTime / 1000).toFixed(1)}s</p>
                        <p className="text-[10px] text-gray-500">Vaqt</p>
                      </div>
                    </div>

                    {problems.length > 0 && (
                      <div className="space-y-2 mb-4">
                        {problems.map((p, i) => {
                          const partial = isPartial(p)
                          const wrong = !p.is_correct
                          const open = openProblems[i] ?? wrong // wrong / partial problems open by default
                          const label = p.label || `${p.number ?? i + 1}-masala`
                          const lowConfidence = String(p.reading_confidence || '').toLowerCase() === 'low'
                          const steps = Array.isArray(p.steps) ? p.steps : []
                          return (
                            <div key={i} className={`rounded-xl border ${
                              p.is_correct ? 'bg-success-50 border-success-100'
                                : partial ? 'bg-accent-50 border-accent-100'
                                : 'bg-danger-50 border-danger-100'
                            }`}>
                              <button onClick={() => setOpenProblems(prev => ({ ...prev, [i]: !open }))}
                                className="w-full flex items-start gap-2 p-3 text-left" aria-expanded={open}>
                                <span className={`mt-0.5 w-6 flex-shrink-0 text-center ${partial ? 'text-accent-600 font-bold text-base leading-5' : ''}`}>
                                  {p.is_correct ? '✅' : partial ? '½' : '❌'}
                                </span>
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium text-gray-700 break-words">
                                    {label}{p.problem_text ? `: ${p.problem_text}` : ''}
                                  </p>
                                  {partial && <p className="text-[11px] text-accent-700 mt-0.5">Yo'l to'g'ri, kichik xato bor — ½ ball</p>}
                                  {lowConfidence && (
                                    <span className="inline-block mt-1 text-[10px] bg-amber-100 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full font-medium">
                                      ✍️ Yozuv noaniq — o'qituvchi tasdiqlasin
                                    </span>
                                  )}
                                </div>
                                {open ? <ChevronUp className="w-4 h-4 text-gray-400 mt-0.5 flex-shrink-0" /> : <ChevronDown className="w-4 h-4 text-gray-400 mt-0.5 flex-shrink-0" />}
                              </button>
                              {open && (
                                <div className="px-3 pb-3 pl-11 space-y-1.5">
                                  {p.student_solution && <p className="text-xs text-gray-500 break-words">Sizning yechimingiz: {p.student_solution}</p>}
                                  {wrong && p.error_explanation && <p className="text-xs text-danger-600">💡 {p.error_explanation}</p>}
                                  {wrong && p.correct_answer && <p className="text-xs text-success-700">✏️ To'g'ri javob: {p.correct_answer}</p>}
                                  {wrong && steps.length > 0 && (
                                    <div className="mt-2 bg-white/70 rounded-lg p-2 space-y-1">
                                      <p className="text-[10px] font-semibold text-gray-500">QADAMLAR:</p>
                                      {steps.map((step, si) => {
                                        const isErrorStep = step.is_correct === false
                                          || (p.error_step != null && Number(step.step_number) === Number(p.error_step))
                                        return isErrorStep ? (
                                          <div key={si} className="text-[11px] bg-danger-100 border-l-4 border-danger-500 rounded-r px-2 py-1 text-danger-700">
                                            <span className="font-semibold">✗ {step.step_number ?? si + 1}-qadam: {step.student_step}</span>
                                            <span className="ml-1 text-[10px] font-bold uppercase tracking-wide">· xato shu yerda</span>
                                            {step.explanation && <p className="text-danger-600 mt-0.5">{step.explanation}</p>}
                                          </div>
                                        ) : (
                                          <p key={si} className="text-[11px] text-gray-600 px-2">
                                            ✓ {step.step_number ?? si + 1}-qadam: {step.student_step}
                                            {step.explanation && <span className="text-gray-500"> — {step.explanation}</span>}
                                          </p>
                                        )
                                      })}
                                    </div>
                                  )}
                                  {p.real_life_example && (
                                    <div className="bg-sky-50 border border-sky-100 rounded-lg p-2">
                                      <p className="text-[11px] text-sky-800">🌍 <span className="font-semibold">Hayotiy misol:</span> {p.real_life_example}</p>
                                    </div>
                                  )}
                                  {wrong && (
                                    <button onClick={() => askAiAboutProblem(p, label)}
                                      className="mt-1 inline-flex items-center gap-1.5 text-xs bg-primary-600 text-white px-3 py-1.5 rounded-lg font-medium hover:bg-primary-700 transition active:scale-95">
                                      <MessageCircle className="w-3.5 h-3.5" /> AI'dan so'rash
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </>
                )
              })()}

              {result.weak_topics && result.weak_topics.length > 0 && (
                <div className="bg-accent-50 rounded-xl p-3 mb-3">
                  <p className="text-xs font-medium text-accent-700">⚠️ Mashq qilish kerak: {result.weak_topics.join(', ')}</p>
                </div>
              )}

              {result.recommendation && (
                <div className="bg-primary-50 rounded-xl p-3 mb-3">
                  <p className="text-xs text-primary-700">📌 {result.recommendation}</p>
                </div>
              )}

              <div className="bg-success-50 rounded-xl p-3 mb-3 text-center">
                <p className="text-xs text-success-600 italic">"{quote.text}"</p>
                {quote.author && <p className="text-[10px] text-success-500 mt-0.5">— {quote.author}</p>}
              </div>

              <button onClick={resetUpload}
                className="btn-secondary w-full rounded-xl">
                <RotateCcw className="w-4 h-4" /> Yangi vazifa tekshirish
              </button>
            </div>
            )
          })()}

          {/* AI CHAT — "AI'dan so'rash" remounts it (key) with the chosen problem */}
          <div ref={chatRef} className="scroll-mt-4">
            <AiChat
              key={chatTarget ? `p-${chatTarget.nonce}` : 'general'}
              telegramId={telegramId}
              submissionId={lastSubmissionId}
              problemNumber={chatTarget?.number ?? null}
              seedMessage={chatTarget?.seed}
              title={chatTarget ? `AI o'qituvchi · ${chatTarget.label}` : undefined}
              topic={selectedSubject}
            />
          </div>
        </div>

        {showRating && <RatingModal onClose={() => {
          setShowRating(false)
          if (pendingExit) doExit()
        }} />}
      </div>
    )
  }

  // === ASOSIY KO'RINISH — FANLAR GRID ===
  return (
    <PullToRefresh>
    <div className="min-h-screen app-bg">
      {/* Header */}
      <div className="glass-nav sticky top-0 z-20 px-4 py-3 border-t-4 border-t-success-500">
        <div className="max-w-lg mx-auto">
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-gray-900 truncate">{name}</h1>
              <p className="text-xs text-gray-500">{grade}-sinf</p>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/student/profile">
                <img src={localStorage.getItem('studentGender') === 'female' ? '/avatars/girl.jpg' : '/avatars/boy.jpg'}
                  alt="Profil" className="w-9 h-9 rounded-full object-cover ring-2 ring-white shadow-sm" />
              </Link>
              <button onClick={handleLogout} className="icon-btn" aria-label="Chiqish">
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto p-4 space-y-4">
        {dailyQuote && (
          <p className="text-xs text-gray-600 italic border-l-2 border-success-400 pl-3">
            "{dailyQuote.text}"{dailyQuote.author && <span className="not-italic text-gray-400"> — {dailyQuote.author}</span>}
          </p>
        )}

        {/* Ota-ona tasdiqlash */}
        {parentRequest && (
          <div className="glass-card rounded-2xl p-4 border border-accent-100 bg-accent-50/70">
            <div className="flex items-center gap-2 mb-2">
              <UserCheck className="w-5 h-5 text-accent-600" />
              <p className="font-medium text-gray-800">Ota-ona so'rovi</p>
            </div>
            <p className="text-sm text-gray-600 mb-3">
              <strong>{parentRequest.parent_name}</strong> (@{parentRequest.parent_username}) sizning ota-onangiz sifatida bog'lanmoqchi. Tasdiqlaysizmi?
            </p>
            <div className="flex gap-2">
              <button onClick={() => handleParentConfirm(true)} disabled={confirmingParent}
                className="flex-1 min-h-[44px] bg-success-500 text-white rounded-xl font-semibold text-sm hover:bg-success-600 disabled:opacity-50">
                Ha, tasdiqlash
              </button>
              <button onClick={() => handleParentConfirm(false)} disabled={confirmingParent}
                className="btn-secondary flex-1 text-sm">
                Yo'q
              </button>
            </div>
          </div>
        )}

        {/* VIRTUAL LABORATORIYA + XATODAN XOTIRAGA */}
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => navigate('/lab')}
            className="glass-card rounded-2xl p-3.5 text-left hover:bg-white/90 transition active:scale-[0.98] flex flex-col gap-2 min-h-[44px]"
          >
            <span className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center text-xl" aria-hidden="true">🧪</span>
            <span className="text-sm font-bold text-blue-700">Virtual laboratoriya</span>
            <span className="text-xs text-gray-500 leading-snug">3D tajribalar: kimyo va fizika — qo'l harakati bilan</span>
          </button>
          <button
            onClick={() => navigate('/student/quiz')}
            className="glass-card rounded-2xl p-3.5 text-left hover:bg-white/90 transition active:scale-[0.98] flex flex-col gap-2 min-h-[44px]"
          >
            <span className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center text-xl" aria-hidden="true">🧠</span>
            <span className="text-sm font-bold text-primary-800">Xatodan xotiraga</span>
            <span className="text-xs text-gray-500 leading-snug">Viktorina o'ynang — xatolar mnemonika bilan esda qoladi</span>
          </button>
        </div>

        {/* TOPSHIRIQLAR (barcha fanlar) */}
        {assignments.length > 0 && (
          <div className="glass-card rounded-2xl p-4">
            <div className="flex items-center gap-2 mb-3">
              <ClipboardList className="w-5 h-5 text-primary-500" />
              <h2 className="text-base font-semibold text-gray-800">Topshiriqlar</h2>
              <span className="text-xs bg-primary-100 text-primary-700 px-2 py-0.5 rounded-full font-medium">{assignments.length}</span>
            </div>
            <div className="space-y-2">
              {assignments.map(a => {
                const isDone = isAssignmentDone(a)
                const labBest = a.lab_experiment ? labBestByAssignment[a.id] : null
                return (
                  <div key={a.id} className={`p-3 rounded-xl border ${isDone ? 'bg-success-50 border-success-200' : 'bg-gray-50/80 border-gray-100'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1">
                        <p className={`text-sm font-medium ${isDone ? 'text-success-700' : 'text-gray-800'}`}>
                          {isDone && '✅ '}{a.title}
                        </p>
                        {a.description && <p className="text-xs text-gray-500 mt-1">{a.description}</p>}
                        <div className="flex items-center gap-3 mt-2 text-[10px] text-gray-400 flex-wrap">
                          {a.lab_experiment && (
                            <span className="bg-primary-50 text-primary-700 px-1.5 py-0.5 rounded font-medium">🧪 Laboratoriya</span>
                          )}
                          {a.subject && <span className="bg-primary-50 text-primary-600 px-1.5 py-0.5 rounded">{displaySubject(a.subject)}</span>}
                          {a.grade && <span>{a.grade}-sinf</span>}
                          <span>{a.teacher_name}</span>
                          {labBest && <span className="text-success-700 font-semibold">Baho: {labBest.score}</span>}
                        </div>
                      </div>
                      {a.lab_experiment ? (
                        <button onClick={() => openLabAssignment(a)}
                          className={`text-xs px-3 min-h-[44px] rounded-xl font-semibold whitespace-nowrap flex-shrink-0 ${isDone ? 'btn-secondary' : 'bg-primary-600 text-white hover:bg-primary-700'}`}>
                          {isDone ? '🔁 Qayta bajarish' : '🧪 Laboratoriyada bajarish'}
                        </button>
                      ) : !isDone && (
                        <button onClick={() => {
                          activeAssignmentRef.current = a
                          setActiveAssignment(a)
                          // Subjects are stored lowercase — match the grade's subject list case-insensitively
                          const match = a.subject && subjects.find(sb => sb.toLowerCase() === String(a.subject).toLowerCase())
                          if (match) {
                            setSelectedSubject(match)
                          } else if (subjects.length > 0) {
                            // Topshiriqning fani sinf ro'yxatida yo'q — birinchi mavjud fanga o'tish
                            setSelectedSubject(subjects[0])
                          }
                        }}
                          className="text-xs bg-primary-600 text-white hover:bg-primary-700 px-3 min-h-[44px] rounded-xl font-semibold flex-shrink-0 whitespace-nowrap">
                          📸 Bajarish
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* FANLAR GRID */}
        <div>
          <h2 className="text-base font-semibold text-gray-800 mb-3">Fanni tanlang</h2>
          <div className="grid grid-cols-2 gap-3">
            {subjects.map(subj => {
              const style = getSubjectStyle(subj)
              // Shu fandagi topshiriqlar soni (bajarilmaganlar)
              const subjectTasks = assignments.filter(a => a.subject?.toLowerCase() === subj.toLowerCase())
              const newCount = subjectTasks.filter(a => !isAssignmentDone(a)).length
              return (
                <button
                  key={subj}
                  onClick={() => setSelectedSubject(subj)}
                  className={`${style.bg} ${style.border} border shadow-glass rounded-2xl p-4 text-left hover:shadow-md transition-all active:scale-[0.97] relative`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-2xl">{style.icon}</span>
                    {newCount > 0 && (
                      <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{newCount}</span>
                    )}
                  </div>
                  <p className={`text-sm font-semibold ${style.text}`}>{subj}</p>
                  {newCount > 0 && <p className="text-[10px] text-red-500 font-medium mt-0.5">Yangi topshiriq!</p>}
                </button>
              )
            })}
          </div>
        </div>

        {/* SO'NGGI TEKSHIRILGANLAR */}
        {recentSubs.length > 0 && (
          <div className="glass-card rounded-2xl p-4">
            <h2 className="text-base font-semibold text-gray-800 mb-3">So'nggi tekshirilganlar</h2>
            <div className="space-y-2">
              {recentSubs.slice(0, 8).map(sub => {
                const style = getSubjectStyle(sub.subject)
                const score = sub.score || 0
                return (
                  <div key={sub.id} className={`p-3 rounded-xl border ${style.border} ${style.bg}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xl">{style.icon}</span>
                        <div className="min-w-0">
                          <p className={`text-sm font-medium truncate ${style.text}`}>{displaySubject(sub.subject, "Fan ko'rsatilmagan")}</p>
                          <p className="text-[10px] text-gray-500">{new Date(sub.created_at).toLocaleString('uz')}</p>
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <span className={`text-lg font-bold ${score >= 80 ? 'text-success-600' : score >= 60 ? 'text-accent-600' : 'text-danger-500'}`}>{score}%</span>
                        <p className="text-[10px] text-gray-400">{sub.correct_count ?? 0}/{sub.total_problems ?? 0}</p>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* BILIM TAHLILI */}
        {analysis && (
          <RiskDashboard
            analysis={analysis}
            title="Mening bilimlarim"
          />
        )}

        {/* AI CHAT (umumiy) */}
        <AiChat
          telegramId={telegramId}
          submissionId={null}
          topic={null}
        />
      </div>

      {showRating && <RatingModal onClose={() => {
        setShowRating(false)
        if (pendingExit) doExit()
      }} />}
    </div>
    </PullToRefresh>
  )
}
