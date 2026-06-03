import { useEffect, useRef, useState } from 'react'
import { formatUSD } from '../utils/format.js'

export default function MacroPanel() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    fetch('/api/macro')
      .then((r) => r.json())
      .then((j) => alive && setData(j))
      .catch((e) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [])

  const assets = data?.assets || []
  const max = assets.reduce((m, a) => Math.max(m, a.value), 0) || 1

  return (
    <section className="rounded-xl bg-ink-800/40 ring-1 ring-white/5 p-4">
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-1">
        <h2 className="text-sm font-semibold text-slate-300">
          🏦 글로벌 자산 규모 비교
        </h2>
        <span className="text-xs text-slate-500">
          자산 클래스 단위 추정 · 개별 종목 시총과 별개 (참고용)
        </span>
      </div>

      {error && (
        <div className="text-rose-400 text-sm py-4">⚠️ 매크로 데이터 로드 실패: {error}</div>
      )}

      <div className="space-y-2.5 mt-3">
        {assets.map((a) => {
          const pct = (a.value / max) * 100
          return (
            <div key={a.key} className="group">
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="text-slate-200 font-medium">{a.label}</span>
                <span className="tabular text-slate-300 font-semibold">
                  {formatUSD(a.value)}
                </span>
              </div>
              <div className="h-7 rounded-md bg-white/5 overflow-hidden relative">
                <div
                  className="h-full rounded-md transition-all duration-700 flex items-center"
                  style={{ width: `${pct}%`, background: a.color }}
                  title={a.note}
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 group-hover:text-slate-200 pointer-events-none">
                  {a.note}
                </span>
              </div>
            </div>
          )
        })}
        {!data && !error && (
          <div className="h-40 rounded-lg bg-white/5 animate-pulse" />
        )}
      </div>
    </section>
  )
}
