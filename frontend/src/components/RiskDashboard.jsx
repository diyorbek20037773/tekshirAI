/**
 * Risk Dashboard — fan/mavzu bo'yicha yashil/sariq/qizil ranglar bilan tahlil.
 * O'quvchi va ota-ona uchun ishlatiladi.
 */

function RiskBar({ label, score, risk }) {
  const colors = {
    green: { bg: 'bg-success-500', light: 'bg-success-50', text: 'text-success-600', dot: 'bg-success-400' },
    yellow: { bg: 'bg-accent-500', light: 'bg-accent-50', text: 'text-accent-600', dot: 'bg-accent-400' },
    red: { bg: 'bg-danger-500', light: 'bg-danger-50', text: 'text-danger-600', dot: 'bg-danger-400' },
  }
  const c = colors[risk] || colors.yellow
  const riskLabels = {
    green: "Yaxshi",
    yellow: "O'rtacha",
    red: "Mashq kerak",
  }

  return (
    <div className={`${c.light} rounded-xl p-3`}>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${c.dot}`} aria-hidden="true" />
          <span className="text-sm font-medium text-gray-700 truncate">{label}</span>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className={`text-xs font-medium ${c.text}`}>{riskLabels[risk]}</span>
          <span className="text-sm font-bold text-gray-800 tabular-nums">{score}%</span>
        </div>
      </div>
      <div className="w-full bg-white/70 rounded-full h-2">
        <div className={`${c.bg} rounded-full h-2 transition-all duration-500`}
          style={{ width: `${Math.min(score, 100)}%` }} />
      </div>
    </div>
  )
}

export default function RiskDashboard({ analysis, title, showRecommendation = true }) {
  if (!analysis || analysis.total_submissions === 0) {
    return (
      <div className="glass-card rounded-xl p-5 text-center">
        <p className="text-sm text-gray-500">Hali tahlil uchun yetarli ma'lumot yo'q</p>
        <p className="text-xs text-gray-400 mt-1">Vazifa tekshiring — tahlil avtomatik ko'rinadi</p>
      </div>
    )
  }

  // Minimal: tinted glass card, the score carries the colour (no saturated gradient)
  const overall = {
    green: { card: 'bg-success-50/80 border-success-100', text: 'text-success-600', dot: 'bg-success-500' },
    yellow: { card: 'bg-accent-50/80 border-accent-100', text: 'text-accent-600', dot: 'bg-accent-500' },
    red: { card: 'bg-danger-50/80 border-danger-100', text: 'text-danger-600', dot: 'bg-danger-500' },
  }
  const o = overall[analysis.risk_level] || overall.yellow

  return (
    <div className="space-y-3">
      {/* Umumiy holat */}
      <div className={`rounded-2xl p-4 border shadow-glass ${o.card}`}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-gray-500">{title || "Umumiy holat"}</p>
            <p className={`text-3xl font-bold tabular-nums ${o.text}`}>{analysis.overall_score}%</p>
          </div>
          <div className="text-right">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-800">
              <span className={`w-2.5 h-2.5 rounded-full ${o.dot}`} aria-hidden="true" />
              {analysis.risk_label}
            </p>
            <p className="text-xs text-gray-500">{analysis.total_submissions} tekshiruv</p>
          </div>
        </div>
      </div>

      {/* Fan va mavzu bo'yicha */}
      {Object.entries(analysis.subjects || {}).map(([subject, data]) => (
        <div key={subject} className="glass-card rounded-2xl p-4">
          <h3 className="text-sm font-semibold text-gray-800 mb-3 capitalize">{subject}</h3>
          <div className="space-y-2">
            {/* Zaif mavzular */}
            {data.weak_topics?.length > 0 && data.weak_topics.map((topic, i) => {
              const topicData = data.topics?.[topic]
              return (
                <RiskBar
                  key={i}
                  label={topic}
                  score={topicData?.score || 40}
                  risk={topicData?.risk || "red"}
                />
              )
            })}

            {/* Kuchli mavzular */}
            {data.strong_topics?.length > 0 && data.strong_topics.slice(0, 3).map((topic, i) => {
              const topicData = data.topics?.[topic]
              return (
                <RiskBar
                  key={`s-${i}`}
                  label={topic}
                  score={topicData?.score || 85}
                  risk={topicData?.risk || "green"}
                />
              )
            })}

            {/* Hech narsa yo'q */}
            {(!data.weak_topics?.length && !data.strong_topics?.length) && (
              <RiskBar label={subject} score={data.avg_score} risk={data.risk} />
            )}
          </div>
        </div>
      ))}

      {/* Tavsiya */}
      {showRecommendation && analysis.recommendation && (
        <div className="bg-primary-50 rounded-xl p-4 border border-primary-100">
          <p className="text-xs text-primary-800">
            📌 <strong>Tavsiya:</strong> {analysis.recommendation}
          </p>
        </div>
      )}
    </div>
  )
}
