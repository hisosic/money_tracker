import { useEffect, useRef, useState, useMemo } from 'react'
import * as d3 from 'd3'
import {
  formatUSD,
  countryLabel,
  flagForCountry,
  sectorLabel,
} from '../utils/format.js'

const DIMS = [
  { key: 'country', label: '🗺️ 국가별' },
  { key: 'sector', label: '🏭 섹터별' },
]

export default function Heatmap({ assets, onPick, currency }) {
  const ref = useRef(null)
  const wrapRef = useRef(null)
  const [dim, setDim] = useState('country')
  const [width, setWidth] = useState(800)
  const height = 360

  // 반응형 너비
  useEffect(() => {
    if (!wrapRef.current) return
    const ro = new ResizeObserver((entries) => {
      setWidth(Math.max(320, entries[0].contentRect.width))
    })
    ro.observe(wrapRef.current)
    return () => ro.disconnect()
  }, [])

  // 차원별 집계
  const groups = useMemo(() => {
    const map = new Map()
    for (const a of assets) {
      const code = dim === 'country' ? a.country : a.sector
      const label = dim === 'country' ? countryLabel(code) : sectorLabel(code)
      const g = map.get(code) || {
        code,
        label,
        total: 0,
        count: 0,
        flag: dim === 'country' ? flagForCountry(code) : null,
      }
      g.total += a.marketCap || 0
      g.count += 1
      map.set(code, g)
    }
    return [...map.values()].sort((a, b) => b.total - a.total)
  }, [assets, dim])

  useEffect(() => {
    if (groups.length === 0) return
    const svg = d3.select(ref.current)
    svg.selectAll('*').remove()
    svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', '100%')
      .attr('height', height)

    const root = d3
      .hierarchy({ children: groups })
      .sum((d) => d.total)
      .sort((a, b) => b.value - a.value)

    d3.treemap().size([width, height]).paddingInner(3).round(true)(root)

    const max = d3.max(groups, (d) => d.total) || 1
    // 색상 강도 = 시가총액 (히트맵). 면적도 시가총액 → 이중 인코딩.
    const color = d3.scaleSequentialSqrt(d3.interpolateInferno).domain([0, max * 1.1])
    const textColor = (v) => (d3.lab(color(v)).l > 62 ? '#0a0e17' : '#f8fafc')

    const node = svg
      .selectAll('g')
      .data(root.leaves())
      .join('g')
      .attr('transform', (d) => `translate(${d.x0},${d.y0})`)

    node
      .append('rect')
      .attr('width', (d) => Math.max(0, d.x1 - d.x0))
      .attr('height', (d) => Math.max(0, d.y1 - d.y0))
      .attr('rx', 5)
      .attr('fill', (d) => color(d.data.total))
      .attr('stroke', '#0a0e17')
      .attr('stroke-width', 1)
      .style('cursor', onPick ? 'pointer' : 'default')
      .on('mouseover', function () {
        d3.select(this).attr('stroke', '#fff').attr('stroke-width', 2)
      })
      .on('mouseout', function () {
        d3.select(this).attr('stroke', '#0a0e17').attr('stroke-width', 1)
      })
      .on('click', (e, d) => onPick && onPick(dim, d.data.code, d.data.label))
      .append('title')
      .text(
        (d) =>
          `${d.data.label}\n${formatUSD(d.data.total)} · ${d.data.count}개 자산\n클릭 → ${d.data.label} 필터`
      )

    const showLabel = (d) => (d.x1 - d.x0) * (d.y1 - d.y0) > 2600
    const big = (d) => (d.x1 - d.x0) * (d.y1 - d.y0) > 8000

    // 국기 (국가별일 때)
    node
      .filter((d) => showLabel(d) && d.data.flag)
      .append('image')
      .attr('href', (d) => d.data.flag)
      .attr('x', 8)
      .attr('y', 8)
      .attr('width', 22)
      .attr('height', 15)
      .attr('preserveAspectRatio', 'xMidYMid slice')
      .style('pointer-events', 'none')

    const label = node
      .filter(showLabel)
      .append('text')
      .attr('x', 8)
      .attr('y', (d) => (d.data.flag ? 38 : 22))
      .style('pointer-events', 'none')

    label
      .append('tspan')
      .text((d) => d.data.label)
      .attr('font-weight', 700)
      .attr('font-size', (d) => (big(d) ? 15 : 12))
      .attr('fill', (d) => textColor(d.data.total))

    label
      .append('tspan')
      .attr('x', 8)
      .attr('dy', (d) => (big(d) ? 20 : 16))
      .text((d) => formatUSD(d.data.total))
      .attr('font-weight', 600)
      .attr('font-size', (d) => (big(d) ? 13 : 11))
      .attr('fill', (d) => textColor(d.data.total))

    label
      .filter(big)
      .append('tspan')
      .attr('x', 8)
      .attr('dy', 16)
      .text((d) => `${d.data.count}개 자산`)
      .attr('font-size', 10)
      .attr('fill', (d) => textColor(d.data.total))
      .attr('fill-opacity', 0.75)
  }, [groups, width, currency])

  return (
    <div ref={wrapRef} className="w-full">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h2 className="text-sm font-semibold text-slate-300">
          {dim === 'country' ? '국가별' : '섹터별'} 시가총액 히트맵
          <span className="text-slate-500 font-normal ml-2">
            (밝을수록 · 클수록 시총 큼)
          </span>
        </h2>
        <div className="flex gap-1.5">
          {DIMS.map((d) => (
            <button
              key={d.key}
              onClick={() => setDim(d.key)}
              className={`px-3 py-1 rounded-full text-sm transition-all ring-1 ${
                dim === d.key
                  ? 'bg-white/90 text-ink-900 ring-transparent font-medium'
                  : 'ring-white/10 text-slate-300 hover:ring-white/25'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>
      {groups.length === 0 ? (
        <div className="h-[360px] flex items-center justify-center text-slate-500 text-sm">
          표시할 데이터가 없습니다.
        </div>
      ) : (
        <svg ref={ref} />
      )}
    </div>
  )
}
