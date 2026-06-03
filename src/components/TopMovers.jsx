import { useEffect, useMemo, useState } from 'react'
import {
  CATEGORY_META,
  CHANGE_FIELD,
  flagFor,
  formatPct,
  formatUSD,
  PERIOD_LABEL,
} from '../utils/format.js'

// 전 자산(주식·코인·금속) 중 선택 기간 급등/급락 상위 종목.
export default function TopMovers({ period = '6m' }) {
  const [assets, setAssets] = useState([])

  useEffect(() => {
    let alive = true
    const load = () =>
      fetch('/api/assets')
        .then((r) => r.json())
        .then((j) => alive && setAssets(j.assets || []))
        .catch(() => {})
    load()
    const id = setInterval(load, 60_000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])

  const { gainers, losers } = useMemo(() => {
    const f = CHANGE_FIELD[period]
    const list = assets
      .filter((a) => Number.isFinite(a[f]) && a.category !== 'commodity')
      .map((a) => ({ ...a, chg: a[f] }))
    const g = [...list].sort((a, b) => b.chg - a.chg).slice(0, 6)
    const l = [...list].sort((a, b) => a.chg - b.chg).slice(0, 6)
    return { gainers: g, losers: l }
  }, [assets, period])

  return (
    <section className="rounded-xl bg-ink-800/40 ring-1 ring-white/5 p-4">
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-3">
        <h2 className="text-sm font-semibold text-slate-300">🚀 급등 · 급락 (전 자산)</h2>
        <span className="text-xs text-slate-500">
          <span className="text-blue-300">{PERIOD_LABEL[period]}</span> 변동률 기준 · 상위 6
        </span>
      </div>
      <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1">
        <MoverList title="급등" up rows={gainers} />
        <MoverList title="급락" up={false} rows={losers} />
      </div>
    </section>
  )
}

function MoverList({ title, up, rows }) {
  return (
    <div>
      <div className={`text-xs mb-1 ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
        {up ? '▲' : '▼'} {title}
      </div>
      {rows.length === 0 && <div className="text-xs text-slate-500 py-2">데이터 없음</div>}
      {rows.map((a, i) => (
        <div
          key={a.id}
          className="flex items-center justify-between gap-2 py-1.5 border-b border-white/5 last:border-0"
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className="text-slate-600 text-xs w-4 text-right">{i + 1}</span>
            <Icon a={a} />
            <span className="truncate text-sm text-slate-200 max-w-[150px]">{a.name}</span>
            <span className="text-xs text-slate-500 shrink-0">{a.symbol}</span>
          </span>
          <span className="flex items-center gap-3 shrink-0 tabular">
            <span className="text-xs text-slate-500">{formatUSD(a.marketCap)}</span>
            <span className={`text-sm font-semibold w-16 text-right ${up ? 'text-emerald-400' : 'text-rose-400'}`}>
              {formatPct(a.chg)}
            </span>
          </span>
        </div>
      ))}
    </div>
  )
}

function Icon({ a }) {
  if (a.image) return <img src={a.image} alt="" className="w-5 h-5 rounded-full shrink-0" />
  const flag = flagFor(a)
  if (flag)
    return <img src={flag} alt="" className="w-5 h-3.5 rounded-sm object-cover ring-1 ring-white/10 shrink-0" />
  return <span className="text-base leading-none shrink-0">{CATEGORY_META[a.category]?.emoji}</span>
}
