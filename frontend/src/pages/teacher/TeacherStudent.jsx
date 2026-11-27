import { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, BookCheck, Target, AlertCircle, Compass, Star, Lightbulb, GraduationCap, RefreshCw, Edit3, Download, Check, X, Image } from 'lucide-react'
import { jsPDF } from 'jspdf'
import { displaySubject } from '../../components/subject'

function SubmissionCard({ sub, studentName }) {
  const [showImage, setShowImage] = useState(false)
  const [editing, setEditing] = useState(false)
  const [newScore, setNewScore] = useState(sub.score || 0)
  const [currentScore, setCurrentScore] = useState(sub.score || 0)
  const [saving, setSaving] = useState(false)
  // List comes without images (include_images=false); the photo is fetched on demand
  const [imageUrl, setImageUrl] = useState(sub.image_url || null)
  const [imageLoading, setImageLoading] = useState(false)
  const [imageError, setImageError] = useState('')

  const hasImage = sub.has_image ?? !!(sub.image_url && sub.image_url.startsWith('data:image'))

  const loadImage = async () => {
    if (imageUrl) return imageUrl
    setImageLoading(true)
    setImageError('')
    try {
      const r = await fetch(`/api/users/submission/${sub.id}/image`)
      const data = r.ok ? await r.json() : null
      if (data?.image_url) {
        setImageUrl(data.image_url)
        return data.image_url
      }
      setImageError("Rasmni yuklab bo'lmadi.")
    } catch {
      setImageError("Server bilan aloqa yo'q.")
    } finally {
      setImageLoading(false)
    }
    return null
  }

  const toggleImage = async () => {
    if (showImage) { setShowImage(false); return }
    const url = await loadImage()
    if (url) setShowImage(true)
  }

  const handleSaveScore = async () => {
    setSaving(true)
    try {
      const r = await fetch(`/api/submissions/${sub.id}/score`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score: Number(newScore) }),
      })
      if (r.ok) { setCurrentScore(Number(newScore)); setEditing(false) }
    } catch {}
    setSaving(false)
  }

  const handleDownloadPDF = async () => {
    const img = hasImage ? await loadImage() : null
    const doc = new jsPDF()
    let y = 20

    doc.setFontSize(16)
    doc.text('TekshirAI — Uyga vazifa natijasi', 20, y); y += 12
    doc.setFontSize(11)
    doc.text(`O'quvchi: ${studentName}`, 20, y); y += 7
    doc.text(`Fan: ${displaySubject(sub.subject, '-')}`, 20, y); y += 7
    doc.text(`Sana: ${sub.created_at ? new Date(sub.created_at).toLocaleString('uz') : ''}`, 20, y); y += 7
    doc.text(`Baho: ${currentScore}%  (${sub.correct_count}/${sub.total_problems} to'g'ri)`, 20, y); y += 12

    if (sub.ai_result?.problems) {
      doc.setFontSize(13)
      doc.text('Masalalar tahlili:', 20, y); y += 8
      doc.setFontSize(10)
      sub.ai_result.problems.forEach(p => {
        if (y > 270) { doc.addPage(); y = 20 }
        const status = p.is_correct ? '[TO\'G\'RI]' : p.score === 0.5 ? '[QISMAN]' : '[XATO]'
        doc.text(`${p.number}. ${status} ${(p.problem_text || '').slice(0, 70)}`, 20, y); y += 6
        if (!p.is_correct && p.error_explanation) {
          doc.text(`   Izoh: ${(p.error_explanation || '').slice(0, 80)}`, 20, y); y += 6
        }
      })
    }

    if (sub.ai_result?.recommendation) {
      y += 5
      doc.setFontSize(11)
      doc.text(`Tavsiya: ${(sub.ai_result.recommendation || '').slice(0, 90)}`, 20, y)
    }

    // Rasm qo'shish
    if (img && img.startsWith('data:image')) {
      try {
        doc.addPage()
        doc.setFontSize(13)
        doc.text('Uyga vazifa rasmi:', 20, 20)
        doc.addImage(img, 'JPEG', 20, 30, 170, 0)
      } catch { /* image could not be embedded — the PDF still has the text part */ }
    }

    doc.save(`${studentName}_${sub.subject || 'fan'}_${String(sub.id).slice(0, 8)}.pdf`)
  }

  return (
    <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
      {/* Header: fan, sana, baho, tugmalar */}
      <div className="flex items-center justify-between mb-3">
        <div>
          <p className="text-sm font-semibold text-gray-800">{displaySubject(sub.subject, "Fan ko'rsatilmagan")}</p>
          <p className="text-xs text-gray-400">{sub.created_at ? new Date(sub.created_at).toLocaleString('uz') : ''}</p>
        </div>
        <div className="flex items-center gap-2">
          {/* Baho */}
          {editing ? (
            <div className="flex items-center gap-1">
              <input type="number" min="0" max="100" value={newScore}
                onChange={e => setNewScore(e.target.value)}
                className="w-14 px-2 py-1 border border-gray-200 rounded text-sm text-center" />
              <button onClick={handleSaveScore} disabled={saving}
                className="p-1 text-success-500 hover:bg-success-50 rounded"><Check className="w-4 h-4" /></button>
              <button onClick={() => setEditing(false)}
                className="p-1 text-gray-400 hover:bg-gray-50 rounded"><X className="w-4 h-4" /></button>
            </div>
          ) : (
            <button onClick={() => { setEditing(true); setNewScore(currentScore) }}
              className="flex items-center gap-1 group">
              <span className={`text-lg font-bold ${
                currentScore >= 80 ? 'text-success-500' : currentScore >= 60 ? 'text-accent-500' : 'text-danger-500'
              }`}>{currentScore}%</span>
              <Edit3 className="w-3 h-3 text-gray-300 group-hover:text-primary-500" />
            </button>
          )}
          <p className="text-xs text-gray-400">{sub.correct_count}/{sub.total_problems}</p>
        </div>
      </div>

      {/* Uyga vazifa rasmi */}
      {hasImage && (
        <div className="mb-3">
          <button onClick={toggleImage} disabled={imageLoading}
            className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 disabled:opacity-60">
            <Image className="w-3 h-3" /> {imageLoading ? 'Yuklanmoqda…' : showImage ? 'Rasmni yashirish' : "Rasmni ko'rish"}
          </button>
          {imageError && <p className="text-[11px] text-danger-500 mt-1">{imageError}</p>}
          {showImage && imageUrl && (
            <img src={imageUrl} alt="Uyga vazifa" className="mt-2 rounded-lg border border-gray-200 max-h-64 w-full object-contain bg-gray-50" />
          )}
        </div>
      )}

      {/* AI natija — masalalar */}
      {sub.ai_result?.problems && (
        <div className="space-y-1 mb-2">
          {sub.ai_result.problems.map((p, i) => (
            <div key={i} className={`text-xs px-2 py-1.5 rounded ${
              p.is_correct ? 'bg-success-50 text-success-700'
                : p.score === 0.5 ? 'bg-accent-50 text-accent-700'
                : 'bg-danger-50 text-danger-700'
            }`}>
              {p.is_correct ? '✅' : p.score === 0.5 ? '½' : '❌'} {p.number}-masala: {p.problem_text?.slice(0, 60)}
              {p.reading_confidence === 'low' && (
                <span className="ml-1 inline-block text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded">Yozuv noaniq — tasdiqlang</span>
              )}
              {!p.is_correct && p.error_explanation && (
                <span className="block text-danger-600 mt-0.5">💡 {p.error_explanation}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {sub.ai_result?.recommendation && (
        <p className="text-xs text-primary-600 mb-3">📌 {sub.ai_result.recommendation}</p>
      )}

      {/* PDF yuklab olish */}
      <button onClick={handleDownloadPDF}
        className="flex items-center gap-1.5 text-xs bg-gray-50 text-gray-600 px-3 py-2 rounded-lg hover:bg-gray-100 transition w-full justify-center border border-gray-200">
        <Download className="w-4 h-4" /> PDF yuklab olish
      </button>
    </div>
  )
}

function CareerPredictionCard({ careerPrediction, careerLoading, onFetch }) {
  return (
    <div className="bg-white rounded-xl p-4 shadow-sm border border-gray-100">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Compass className="w-5 h-5 text-purple-500" />
          <h2 className="text-base font-semibold text-gray-800">Kasb yo'nalishi</h2>
        </div>
        {!careerLoading && (
          <button onClick={onFetch}
            className="flex items-center gap-1 text-xs bg-purple-50 text-purple-600 px-3 py-1.5 rounded-lg hover:bg-purple-100 transition">
            <RefreshCw className="w-3 h-3" />
            {careerPrediction ? "Yangilash" : "Aniqlash"}
          </button>
        )}
      </div>

      {careerLoading ? (
        <div className="text-center py-6">
          <div className="animate-spin rounded-full h-8 w-8 border-4 border-purple-200 border-t-purple-500 mx-auto"></div>
          <p className="text-xs text-gray-400 mt-2">AI tahlil qilmoqda...</p>
        </div>
      ) : careerPrediction?.career_directions?.length > 0 ? (
        <div className="space-y-3">
          {careerPrediction.career_directions.map((career, i) => (
            <div key={i} className="border border-gray-100 rounded-lg p-3 hover:border-purple-200 transition">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xl">{career.career_emoji}</span>
                  <div>
                    <p className="text-sm font-semibold text-gray-800">{career.career_name}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{career.reason}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1 bg-purple-50 px-2 py-1 rounded-full">
                  <Star className="w-3 h-3 text-purple-500" />
                  <span className="text-xs font-bold text-purple-600">{career.match_score}%</span>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {career.key_subjects?.map((subj, j) => (
                  <span key={j} className="text-[10px] bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full">{subj}</span>
                ))}
              </div>
              <div className="mt-2 flex items-start gap-1">
                <Lightbulb className="w-3 h-3 text-amber-500 mt-0.5 shrink-0" />
                <p className="text-xs text-gray-600">{career.advice}</p>
              </div>
              <div className="mt-2 w-full bg-gray-100 rounded-full h-1.5">
                <div className="bg-gradient-to-r from-purple-400 to-purple-600 h-1.5 rounded-full transition-all"
                  style={{ width: `${career.match_score}%` }}></div>
              </div>
            </div>
          ))}
          {careerPrediction.overall_summary && (
            <div className="bg-purple-50 rounded-lg p-3 border border-purple-100">
              <div className="flex items-center gap-1 mb-1">
                <GraduationCap className="w-4 h-4 text-purple-600" />
                <p className="text-xs font-semibold text-purple-700">Xulosa</p>
              </div>
              <p className="text-xs text-purple-600">{careerPrediction.overall_summary}</p>
            </div>
          )}
          {careerPrediction.improvement_plan && (
            <div className="bg-blue-50 rounded-lg p-3 border border-blue-100">
              <p className="text-xs font-semibold text-blue-700 mb-1">Tavsiya</p>
              <p className="text-xs text-blue-600">{careerPrediction.improvement_plan}</p>
            </div>
          )}
          <p className="text-[10px] text-gray-400 text-center">
            Bu AI tavsiyasi bo'lib, yakuniy baho emas.
          </p>
        </div>
      ) : (
        <div className="text-center py-4">
          <Compass className="w-8 h-8 text-gray-300 mx-auto mb-2" />
          <p className="text-xs text-gray-400">"Aniqlash" tugmasini bosing — AI o'quvchining kasb yo'nalishini tahlil qiladi</p>
        </div>
      )}
    </div>
  )
}

export default function TeacherStudent() {
  const { id } = useParams()

  const [realData, setRealData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [careerPrediction, setCareerPrediction] = useState(null)
  const [careerLoading, setCareerLoading] = useState(false)

  const fetchCareerPrediction = async (tgId) => {
    setCareerLoading(true)
    try {
      const r = await fetch(`/api/analysis/career-prediction/${tgId}`)
      const data = await r.json()
      if (data.career_directions) setCareerPrediction(data)
    } catch (e) { /* ignore */ }
    finally { setCareerLoading(false) }
  }

  useEffect(() => {
    fetch(`/api/users/student/${id}/submissions?include_images=false`)
      .then(r => (r.ok ? r.json() : null))
      // 404 / error bodies have no `student` — treat them as "not found" instead of crashing
      .then(data => setRealData(data?.student ? data : null))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [id])

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-4 border-primary-200 border-t-primary-500"></div>
      </div>
    )
  }

  if (!realData) {
    return (
      <div className="min-h-screen bg-gray-50 p-4">
        <Link to="/teacher" className="text-primary-500">← Orqaga</Link>
        <p className="mt-4 text-gray-500">O'quvchi topilmadi</p>
      </div>
    )
  }

  const student = realData.student
  const submissions = Array.isArray(realData.submissions) ? realData.submissions : []
  const avgScore = submissions.length > 0
    ? Math.round(submissions.reduce((a, s) => a + (s.score || 0), 0) / submissions.length)
    : 0

  // Zaif mavzular yig'ish
  const weakTopics = new Set()
  submissions.forEach(s => {
    if (s.ai_result?.weak_topics) {
      s.ai_result.weak_topics.forEach(t => weakTopics.add(t))
    }
  })

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-4 py-4">
        <div className="max-w-lg mx-auto flex items-center gap-3">
          <Link to="/teacher" className="p-2 hover:bg-gray-100 rounded-lg">
            <ArrowLeft className="w-5 h-5 text-gray-600" />
          </Link>
          <img src={student.gender === 'female' ? '/avatars/girl.jpg' : '/avatars/boy.jpg'}
            alt="" className="w-10 h-10 rounded-full object-cover border-2 border-gray-200" />
          <div>
            <h1 className="text-lg font-bold text-gray-800">{student.full_name}</h1>
            <p className="text-xs text-gray-500">
              {student.grade ? `${student.grade}-sinf` : ''} {student.username ? `| @${student.username}` : ''}
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto p-4 space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <div className="bg-white rounded-xl p-3 text-center border border-gray-100">
            <BookCheck className="w-5 h-5 text-primary-500 mx-auto mb-1" />
            <p className="text-lg font-bold text-gray-800">{submissions.length}</p>
            <p className="text-[10px] text-gray-500">Tekshiruvlar</p>
          </div>
          <div className="bg-white rounded-xl p-3 text-center border border-gray-100">
            <Target className="w-5 h-5 text-success-500 mx-auto mb-1" />
            <p className="text-lg font-bold text-gray-800">{avgScore}%</p>
            <p className="text-[10px] text-gray-500">O'rtacha</p>
          </div>
          <div className="bg-white rounded-xl p-3 text-center border border-gray-100">
            <AlertCircle className="w-5 h-5 text-accent-500 mx-auto mb-1" />
            <p className="text-lg font-bold text-gray-800">{weakTopics.size}</p>
            <p className="text-[10px] text-gray-500">Zaif mavzu</p>
          </div>
        </div>

        {weakTopics.size > 0 && (
          <div className="bg-accent-50 rounded-xl p-3 border border-accent-200">
            <p className="text-xs font-medium text-accent-700">
              ⚠️ Zaif mavzular: {[...weakTopics].join(', ')}
            </p>
          </div>
        )}

        {/* === KASB YO'NALISHI (real) === */}
        <CareerPredictionCard
          careerPrediction={careerPrediction}
          careerLoading={careerLoading}
          onFetch={() => fetchCareerPrediction(id)}
        />

        {/* Submissionlar */}
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-gray-800">Tekshiruvlar ({submissions.length})</h2>
          {submissions.length === 0 ? (
            <div className="bg-white rounded-xl p-6 text-center border border-gray-100">
              <p className="text-sm text-gray-400">Hali tekshiruv yo'q</p>
            </div>
          ) : (
            submissions.map(sub => (
              <SubmissionCard key={sub.id} sub={sub} studentName={student.full_name} />
            ))
          )}
        </div>
      </div>
    </div>
  )
}
