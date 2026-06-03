import { useEffect, useState } from 'react'
import { countryLabel, flagForCountry } from '../utils/format.js'

// 실시간 채권 금리(국채 10년 수익률) + 중앙은행 기준금리.
//   채권은 '시가총액'이 아니라 '수익률(%)' 지표 → 별도 패널로 표시.
//   네이버 marketIndex(majors) 실시간/지연 시세.
export default function RatesPanel() {
  const [data, setData] = useState(null)

  useEffect(() => {
    let alive = true
    const load = () =>
      fetch('/api/rates')
        .then((r) => r.json())
        .then((j) => alive && setData(j))
        .catch(() => {})
    load()
    const t = setInterval(load, 60_000) // 실시간 — 60초마다 갱신
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  const bonds = data?.bonds || []
  const policy = data?.policy || []
  const hasData = bonds.length > 0

  return (
    <section className="rounded-xl bg-ink-800/40 ring-1 ring-white/5 p-4">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
        <h2 className="text-sm font-semibold text-slate-300">🏦 채권 금리 · 기준금리</h2>
        <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          실시간 (네이버)
        </span>
      </div>
      <p className="text-[11px] text-slate-500 mb-4">
        수익률(%) 지표이며 시가총액이 아닙니다 · 금리 ▲ = 채권 가격 ↓
      </p>

      {!hasData ? (
        <div className="h-24 flex items-center justify-center text-slate-500 text-sm">
          금리 데이터를 불러오는 중…
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-x-8 gap-y-2">
          <div>
            <div className="text-xs text-slate-400 mb-2">국채 10년 수익률</div>
            <div className="space-y-1.5">
              {bonds.map((b) => (
                <RateRow key={b.code || b.name} item={b} showChange />
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-400 mb-2">중앙은행 기준금리</div>
            <div className="space-y-1.5">
              {policy.map((p) => (
                <RateRow key={p.code || p.name} item={p} />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

function RateRow({ item, showChange }) {
  const flag = flagForCountry(item.country)
  const label = item.country ? countryLabel(item.country) : item.name
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="flex items-center gap-2 min-w-0 text-slate-300">
        {flag ? (
          <img src={flag} alt="" className="w-5 h-3.5 rounded-[2px] object-cover ring-1 ring-white/10" />
        ) : (
          <span className="w-5" />
        )}
        <span className="truncate" title={item.name}>
          {label}
        </span>
      </span>
      <span className="flex items-center gap-2 shrink-0 tabular">
        <span className="font-semibold text-slate-100">{item.value.toFixed(2)}%</span>
        {showChange && <ChangeBadge change={item.change} dir={item.dir} />}
      </span>
    </div>
  )
}

// 금리 변동(bp) — 상승=빨강(채권가↓), 하락=초록(채권가↑), 보합=회색
function ChangeBadge({ change, dir }) {
  if (!Number.isFinite(change) || change === 0 || dir === 'UNCHANGED') {
    return <span className="w-16 text-right text-slate-500">–</span>
  }
  const up = dir === 'RISING' || change > 0
  const bp = Math.abs(change) * 100
  return (
    <span className={`w-16 text-right ${up ? 'text-rose-400' : 'text-emerald-400'}`}>
      {up ? '▲' : '▼'} {bp.toFixed(1)}bp
    </span>
  )
}
