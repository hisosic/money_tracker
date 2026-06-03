import { useEffect, useMemo, useRef, useState } from 'react'
import * as d3 from 'd3'
import { CATEGORY_META, categoryColor } from '../utils/format.js'

// 자산군 월별 사이클 — '1년 전 = 100' 시총가중 성과 인덱스. 왼쪽=과거 → 오른쪽=현재.
//   주식·금속·원자재 = 실제 월별, 코인 = 기간수익률 환산(변곡점만).
const ymLabel = (ym) => {
  const [y, m] = ym.split('-')
  return `'${y.slice(2)}.${Number(m)}`
}
const M = { top: 16, right: 52, bottom: 30, left: 44 }
const CHART_H = 340

export default function CycleChart() {
  const wrapRef = useRef(null)
  const svgRef = useRef(null)
  const [data, setData] = useState({ months: [], series: {} })
  const [width, setWidth] = useState(800)
  const [hover, setHover] = useState(null) // { ym, mx, my }

  useEffect(() => {
    let alive = true
    const load = () =>
      fetch('/api/class-series')
        .then((r) => r.json())
        .then((j) => alive && setData(j))
        .catch(() => {})
    load()
    const id = setInterval(load, 5 * 60_000)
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

  const { months } = data
  const series = useMemo(() => {
    return Object.entries(data.series || {})
      .filter(([cat]) => CATEGORY_META[cat])
      .map(([cat, arr]) => ({
        category: cat,
        points: months.map((ym, i) => ({ ym, v: arr[i] })).filter((p) => p.v != null),
        last: [...arr].reverse().find((v) => v != null) ?? null,
      }))
      .sort((a, b) => (b.last ?? -1e9) - (a.last ?? -1e9))
  }, [data, months])

  useEffect(() => {
    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove()
    if (months.length === 0 || series.length === 0) return

    const m = M
    const H = CHART_H
    const innerW = width - m.left - m.right
    const innerH = H - m.top - m.bottom
    svg.attr('viewBox', `0 0 ${width} ${H}`).attr('width', '100%').attr('height', H)
    const g = svg.append('g').attr('transform', `translate(${m.left},${m.top})`)

    const x = d3.scalePoint().domain(months).range([0, innerW]).padding(0.5)
    const allV = series.flatMap((s) => s.points.map((p) => p.v))
    // 10년 성장폭이 커서 로그축 (배수 비교에 적합)
    const lo = Math.max(1, Math.min(100, d3.min(allV) ?? 100) * 0.9)
    const hi = Math.max(100, d3.max(allV) ?? 100) * 1.1
    const y = d3.scaleLog().domain([lo, hi]).range([innerH, 0])

    // y 그리드 (100 기준선 강조)
    const yticks = y.ticks(6)
    g.selectAll('.gy')
      .data(yticks)
      .join('line')
      .attr('x1', 0).attr('x2', innerW)
      .attr('y1', (d) => y(d)).attr('y2', (d) => y(d))
      .attr('stroke', (d) => (d === 100 ? 'rgba(148,163,184,0.45)' : 'rgba(148,163,184,0.08)'))
    g.selectAll('.gyl')
      .data(yticks)
      .join('text')
      .attr('x', -8).attr('y', (d) => y(d)).attr('dy', '0.32em')
      .attr('text-anchor', 'end').attr('fill', '#94a3b8').attr('font-size', 10)
      .text((d) => Math.round(d))

    // x 라벨 (연도별 — 1월 기준)
    g.selectAll('.gxl')
      .data(months.filter((ym) => ym.endsWith('-01')))
      .join('text')
      .attr('x', (d) => x(d)).attr('y', innerH + 18)
      .attr('text-anchor', 'middle').attr('fill', '#94a3b8').attr('font-size', 10)
      .text((d) => d.slice(0, 4))

    const line = d3
      .line()
      .x((p) => x(p.ym))
      .y((p) => y(p.v))
      .curve(d3.curveMonotoneX)

    for (const s of series) {
      const col = categoryColor(s.category)
      const path = g
        .append('path')
        .datum(s.points)
        .attr('fill', 'none').attr('stroke', col).attr('stroke-width', 2.5)
        .attr('stroke-linejoin', 'round').attr('d', line)
      const len = path.node().getTotalLength()
      path
        .attr('stroke-dasharray', `${len} ${len}`).attr('stroke-dashoffset', len)
        .transition().duration(800).ease(d3.easeCubicOut).attr('stroke-dashoffset', 0)

      const end = s.points.at(-1)
      if (end) {
        g.append('text')
          .attr('x', x(end.ym) + 8).attr('y', y(end.v)).attr('dy', '0.32em')
          .attr('fill', col).attr('font-size', 11).attr('font-weight', 700)
          .text(CATEGORY_META[s.category].emoji)
      }
    }

    // 월별 세로 히트영역 (호버 → 툴팁/크로스헤어는 React 오버레이로 처리, 재그리기 없음)
    const step = innerW / Math.max(1, months.length - 1)
    g.selectAll('.hit')
      .data(months)
      .join('rect')
      .attr('x', (d) => x(d) - step / 2).attr('y', 0)
      .attr('width', step).attr('height', innerH)
      .attr('fill', 'transparent').style('cursor', 'crosshair')
      .on('mouseenter mousemove', function (event, d) {
        const [mx, my] = d3.pointer(event, wrapRef.current)
        setHover({ ym: d, mx, my, px: m.left + x(d) }) // px = 스냅된 세로선 위치
      })
      .on('mouseleave', () => setHover(null))
  }, [series, months, width])

  const tip = useMemo(() => {
    if (!hover) return null
    const i = months.indexOf(hover.ym)
    const rows = series
      .map((s) => ({ category: s.category, v: data.series[s.category]?.[i] ?? null }))
      .sort((a, b) => (b.v ?? -1e9) - (a.v ?? -1e9))
    return { ym: hover.ym, rows }
  }, [hover, series, months, data])

  const W = wrapRef.current?.clientWidth || width
  const tipW = 190
  const tipLeft = hover ? Math.max(4, Math.min(hover.mx + 14, W - tipW - 4)) : 0
  const tipTop = hover ? Math.max(4, hover.my - 10) : 0

  return (
    <section className="rounded-xl bg-ink-800/40 ring-1 ring-white/5 p-4">
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-1">
        <h2 className="text-sm font-semibold text-slate-300">🔄 자산군 사이클</h2>
        <div className="flex items-center gap-3 flex-wrap">
          {series.map((s) => (
            <span key={s.category} className="flex items-center gap-1.5 text-xs text-slate-300">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: categoryColor(s.category) }} />
              {CATEGORY_META[s.category].label}
            </span>
          ))}
        </div>
      </div>
      <p className="text-[11px] text-slate-500 mb-2">
        각 자산군 데이터 시작 = 100 시총가중 성과 인덱스(로그축) · 주식·금속·원자재 ~10년, 가상화폐는
        코인게코 무료 한계로 ~1년만 · 왼쪽=과거 → 오른쪽=현재
      </p>
      <div ref={wrapRef} className="w-full relative">
        <svg ref={svgRef} />
        {hover && (
          <div
            className="absolute pointer-events-none border-l border-dashed border-blue-400/60"
            style={{ left: hover.px, top: M.top, height: CHART_H - M.top - M.bottom }}
          />
        )}
        {tip && (
          <div
            className="absolute z-20 pointer-events-none rounded-lg bg-ink-900/95 ring-1 ring-white/15 shadow-xl px-3 py-2 text-xs"
            style={{ left: tipLeft, top: tipTop, width: tipW }}
          >
            <div className="pb-1.5 mb-1.5 border-b border-white/10 font-semibold text-slate-100">
              {ymLabel(tip.ym)} · 지수(시작=100)
            </div>
            {tip.rows.map((r) => (
              <div key={r.category} className="flex items-center justify-between gap-2 tabular">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <span className="w-2 h-2 rounded-full" style={{ background: categoryColor(r.category) }} />
                  {CATEGORY_META[r.category].label}
                </span>
                <span style={{ color: r.v == null ? '#64748b' : r.v >= 100 ? '#34d399' : '#fb7185' }}>
                  {r.v == null ? '—' : r.v.toFixed(0) + (r.v >= 100 ? ` (+${(r.v - 100).toFixed(0)}%)` : ` (${(r.v - 100).toFixed(0)}%)`)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
