import { useEffect, useMemo, useRef, useState } from 'react'
import * as d3 from 'd3'
import {
  countryLabel,
  flagForCountry,
  formatPct,
  formatUSD,
  PERIOD_LABEL,
  PERIODS,
} from '../utils/format.js'

const PKEYS = PERIODS.map((p) => p.key)
const FIELD = {
  '24h': 'change24h',
  '1m': 'change1m',
  '3m': 'change3m',
  '6m': 'change6m',
  '1y': 'change1y',
}
const signUSD = (n) => (n < 0 ? '-' : '+') + formatUSD(Math.abs(n))

// 국가별 자금 시총 막대그래프. 막대 호버 시 그 나라 종목별 등락(기여도) 분해 툴팁 표시.
export default function CountryFlowChart({ period = '6m', currency }) {
  const wrapRef = useRef(null)
  const svgRef = useRef(null)
  const [assets, setAssets] = useState([])
  const [width, setWidth] = useState(800)
  const [hover, setHover] = useState(null) // { code, mx, my }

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

  useEffect(() => {
    if (!wrapRef.current) return
    const ro = new ResizeObserver((e) => setWidth(Math.max(340, e[0].contentRect.width)))
    ro.observe(wrapRef.current)
    return () => ro.disconnect()
  }, [])

  // 국가별 집계 (시총 + 기간 가중평균 변동률 + 종목 리스트)
  const countryData = useMemo(() => {
    const map = {}
    for (const a of assets) {
      if (!a.country || a.country === 'crypto' || a.country === 'world') continue
      if (a.category === 'realestate') continue // 부동산 제외 (히트맵·흐름과 일치)
      const m = map[a.country] || (map[a.country] = { country: a.country, marketCap: 0, assets: [] })
      m.marketCap += a.marketCap || 0
      m.assets.push(a)
    }
    const arr = Object.values(map)
    for (const m of arr) {
      m.pct = {}
      for (const p of PKEYS) {
        const f = FIELD[p]
        let w = 0
        let mc = 0
        for (const a of m.assets) {
          const v = a[f]
          if (Number.isFinite(v)) {
            w += a.marketCap * v
            mc += a.marketCap
          }
        }
        m.pct[p] = mc ? w / mc : null
      }
      m.assets.sort((a, b) => b.marketCap - a.marketCap)
    }
    arr.sort((a, b) => b.marketCap - a.marketCap)
    return arr
  }, [assets])

  useEffect(() => {
    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove()
    if (countryData.length === 0) return

    const shown = countryData.slice(0, 12)
    const rowH = 30
    const m = { top: 14, right: 150, bottom: 30, left: 122 }
    const innerW = width - m.left - m.right
    const innerH = shown.length * rowH
    const H = innerH + m.top + m.bottom

    svg.attr('viewBox', `0 0 ${width} ${H}`).attr('width', '100%').attr('height', H)
    const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`)

    const pastMc = (c) => {
      if (period === '24h') return c.marketCap
      const pct = c.pct[period]
      if (!Number.isFinite(pct)) return null
      const denom = 1 + pct / 100
      return denom > 0 ? c.marketCap / denom : null
    }
    const maxMc = d3.max(shown, (c) => c.marketCap) || 1
    const x = d3.scaleLinear().domain([0, maxMc * 1.02]).range([0, innerW])
    const yb = d3.scaleBand().domain(shown.map((c) => c.country)).range([0, innerH]).padding(0.32)
    const dirColor = (pct) => (!Number.isFinite(pct) ? '#64748b' : pct >= 0 ? '#22c55e' : '#fb7185')

    const xTicks = x.ticks(5)
    g.selectAll('.grid')
      .data(xTicks)
      .join('line')
      .attr('x1', (d) => x(d))
      .attr('x2', (d) => x(d))
      .attr('y1', 0)
      .attr('y2', innerH)
      .attr('stroke', 'rgba(148,163,184,0.08)')
    g.selectAll('.xlab')
      .data(xTicks)
      .join('text')
      .attr('x', (d) => x(d))
      .attr('y', innerH + 18)
      .attr('text-anchor', 'middle')
      .attr('fill', '#94a3b8')
      .attr('font-size', 10)
      .text((d) => (d === 0 ? '$0' : formatUSD(d)))

    const row = g
      .selectAll('g.row')
      .data(shown)
      .join('g')
      .attr('class', 'row')
      .attr('transform', (c) => `translate(0,${yb(c.country)})`)

    const bh = yb.bandwidth()

    // 행 전체 히트영역 (하이라이트 + 호버 툴팁)
    row
      .append('rect')
      .attr('x', -m.left)
      .attr('y', -yb.step() * yb.padding() * 0.5)
      .attr('width', m.left + innerW + m.right)
      .attr('height', yb.step())
      .attr('fill', 'transparent')
      .style('cursor', 'pointer')
      .on('mouseenter mousemove', function (event, c) {
        d3.select(this).attr('fill', 'rgba(255,255,255,0.05)')
        const [mx, my] = d3.pointer(event, wrapRef.current)
        setHover({ code: c.country, mx, my })
      })
      .on('mouseleave', function () {
        d3.select(this).attr('fill', 'transparent')
        setHover(null)
      })

    row
      .append('image')
      .attr('href', (c) => flagForCountry(c.country) || '')
      .attr('x', -m.left + 4)
      .attr('y', bh / 2 - 6)
      .attr('width', 18)
      .attr('height', 12)
      .attr('preserveAspectRatio', 'xMidYMid slice')
      .style('pointer-events', 'none')
    row
      .append('text')
      .attr('x', -m.left + 26)
      .attr('y', bh / 2)
      .attr('dy', '0.32em')
      .attr('fill', '#e6ebf5')
      .attr('font-size', 12)
      .attr('font-weight', 600)
      .style('pointer-events', 'none')
      .text((c) => countryLabel(c.country))

    row
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('height', bh)
      .attr('rx', 4)
      .attr('fill', (c) => dirColor(c.pct[period]))
      .attr('fill-opacity', 0.85)
      .style('pointer-events', 'none')
      .attr('width', 0)
      .transition()
      .duration(700)
      .ease(d3.easeCubicOut)
      .attr('width', (c) => Math.max(0, x(c.marketCap)))

    row.append('line').each(function (c) {
      const pm = pastMc(c)
      if (!Number.isFinite(pm) || Math.abs(pm - c.marketCap) / c.marketCap < 0.005) {
        d3.select(this).remove()
        return
      }
      d3.select(this)
        .attr('x1', x(pm))
        .attr('x2', x(pm))
        .attr('y1', -2)
        .attr('y2', bh + 2)
        .attr('stroke', '#cbd5e1')
        .attr('stroke-width', 1.2)
        .attr('stroke-dasharray', '2 2')
        .attr('opacity', 0.7)
        .style('pointer-events', 'none')
    })

    const lab = row
      .append('text')
      .attr('x', (c) => x(c.marketCap) + 8)
      .attr('y', bh / 2)
      .attr('dy', '0.32em')
      .attr('font-size', 11)
      .style('pointer-events', 'none')
    lab.append('tspan').attr('fill', '#e6ebf5').attr('font-weight', 700).text((c) => formatUSD(c.marketCap))
    lab
      .append('tspan')
      .attr('dx', 6)
      .attr('fill', (c) => dirColor(c.pct[period]))
      .attr('font-size', 10)
      .attr('font-family', 'ui-monospace, monospace')
      .text((c) => (Number.isFinite(c.pct[period]) ? formatPct(c.pct[period]) : ''))
  }, [countryData, period, width, currency])

  // 호버 툴팁 내용
  const tip = useMemo(() => {
    if (!hover) return null
    const c = countryData.find((x) => x.country === hover.code)
    if (!c) return null
    const f = FIELD[period]
    const movers = c.assets
      .map((a) => ({
        name: a.name || a.symbol,
        chg: a[f],
        contrib: a.marketCap * ((a[f] || 0) / 100),
      }))
      .filter((m) => Number.isFinite(m.chg))
    const gainers = movers.filter((m) => m.chg > 0).sort((a, b) => b.contrib - a.contrib).slice(0, 5)
    const losers = movers.filter((m) => m.chg < 0).sort((a, b) => a.contrib - b.contrib).slice(0, 5)
    return { c, gainers, losers }
  }, [hover, countryData, period])

  const W = wrapRef.current?.clientWidth || width
  const tipW = 250
  const tipLeft = hover ? Math.max(4, Math.min(hover.mx + 16, W - tipW - 4)) : 0
  const tipTop = hover ? hover.my + 12 : 0

  return (
    <section className="rounded-xl bg-ink-800/40 ring-1 ring-white/5 p-4">
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-2">
        <h2 className="text-sm font-semibold text-slate-300">🏙️ 국가별 자금 시총</h2>
        <span className="text-xs text-slate-500">
          현재 시가총액(USD) · 상위 12개국 · 막대색 = <span className="text-emerald-400">상승</span>/
          <span className="text-rose-400">하락</span> · <span className="text-blue-300">{PERIOD_LABEL[period]} 기준</span> ·{' '}
          <span className="text-slate-400">막대에 마우스 올리면 종목별 등락</span>
        </span>
      </div>
      <div ref={wrapRef} className="w-full relative">
        <svg ref={svgRef} />
        {tip && (
          <div
            className="absolute z-20 pointer-events-none rounded-lg bg-ink-900/95 ring-1 ring-white/15 shadow-xl px-3 py-2 text-xs"
            style={{ left: tipLeft, top: tipTop, width: tipW }}
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-white/10">
              <span className="flex items-center gap-1.5 font-semibold text-slate-100">
                <img src={flagForCountry(tip.c.country)} alt="" className="w-4 h-3 rounded-sm" />
                {countryLabel(tip.c.country)}
              </span>
              <span className="text-slate-300 tabular">{formatUSD(tip.c.marketCap)}</span>
            </div>
            <div className="mb-1.5 text-slate-400">
              {PERIOD_LABEL[period]}{' '}
              <span style={{ color: tip.c.pct[period] >= 0 ? '#34d399' : '#fb7185' }}>
                {Number.isFinite(tip.c.pct[period]) ? formatPct(tip.c.pct[period]) : '—'}
              </span>
            </div>
            {tip.gainers.length > 0 && (
              <div className="mb-1">
                <div className="text-emerald-400 mb-0.5">▲ 상승 기여</div>
                {tip.gainers.map((m, i) => (
                  <MoverRow key={`g${i}`} m={m} />
                ))}
              </div>
            )}
            {tip.losers.length > 0 && (
              <div>
                <div className="text-rose-400 mb-0.5">▼ 하락 기여</div>
                {tip.losers.map((m, i) => (
                  <MoverRow key={`l${i}`} m={m} />
                ))}
              </div>
            )}
            {tip.gainers.length === 0 && tip.losers.length === 0 && (
              <div className="text-slate-500">해당 기간 변동 데이터 없음</div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

function MoverRow({ m }) {
  const up = m.chg >= 0
  return (
    <div className="flex items-center justify-between gap-2 tabular">
      <span className="truncate max-w-[120px] text-slate-300">{m.name}</span>
      <span className="flex items-center gap-2 shrink-0">
        <span style={{ color: up ? '#34d399' : '#fb7185' }}>{formatPct(m.chg)}</span>
        <span className="text-slate-500 w-[64px] text-right">{signUSD(m.contrib)}</span>
      </span>
    </div>
  )
}
