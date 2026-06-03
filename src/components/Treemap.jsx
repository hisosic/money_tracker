import { useEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import { categoryColor, formatUSD, CATEGORY_META } from '../utils/format.js'

export default function Treemap({ assets, onPick, currency }) {
  const ref = useRef(null)
  const wrapRef = useRef(null)
  const [size, setSize] = useState({ w: 800, h: 460 })

  // 반응형 너비
  useEffect(() => {
    if (!wrapRef.current) return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width
      setSize({ w: Math.max(320, w), h: 460 })
    })
    ro.observe(wrapRef.current)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!assets || assets.length === 0) return
    const { w, h } = size
    const svg = d3.select(ref.current)
    svg.selectAll('*').remove()
    svg.attr('viewBox', `0 0 ${w} ${h}`).attr('width', '100%').attr('height', h)

    // 상위 N개만 + 카테고리별 그룹핑
    const top = assets.slice(0, 80)
    const root = d3
      .hierarchy({ children: top })
      .sum((d) => d.marketCap)
      .sort((a, b) => b.value - a.value)

    d3.treemap().size([w, h]).paddingInner(2).round(true)(root)

    const node = svg
      .selectAll('g')
      .data(root.leaves())
      .join('g')
      .attr('transform', (d) => `translate(${d.x0},${d.y0})`)

    const color = (d) => categoryColor(d.data.category)

    node
      .append('rect')
      .attr('width', (d) => Math.max(0, d.x1 - d.x0))
      .attr('height', (d) => Math.max(0, d.y1 - d.y0))
      .attr('rx', 4)
      .attr('fill', color)
      .attr('fill-opacity', 0.85)
      .attr('stroke', '#0a0e17')
      .attr('stroke-width', 1)
      .style('cursor', onPick ? 'pointer' : 'default')
      .on('mouseover', function () {
        d3.select(this).attr('fill-opacity', 1)
      })
      .on('mouseout', function () {
        d3.select(this).attr('fill-opacity', 0.85)
      })
      .on('click', (e, d) => onPick && onPick(d.data.category))
      .append('title')
      .text(
        (d) =>
          `${d.data.name} (${d.data.symbol})\n${CATEGORY_META[d.data.category]?.label}\n${formatUSD(d.data.marketCap)}\n클릭 → ${CATEGORY_META[d.data.category]?.label} 필터`
      )

    const label = node
      .append('text')
      .attr('x', 6)
      .attr('y', 16)
      .attr('fill', '#0a0e17')
      .attr('font-weight', 700)
      .style('pointer-events', 'none')

    label
      .append('tspan')
      .text((d) => d.data.symbol)
      .attr('font-size', (d) => {
        const area = (d.x1 - d.x0) * (d.y1 - d.y0)
        return area > 9000 ? 14 : area > 3000 ? 11 : 0
      })

    label
      .append('tspan')
      .attr('x', 6)
      .attr('dy', 15)
      .attr('font-weight', 500)
      .attr('fill', '#0a0e17')
      .attr('fill-opacity', 0.8)
      .text((d) => formatUSD(d.data.marketCap))
      .attr('font-size', (d) => {
        const area = (d.x1 - d.x0) * (d.y1 - d.y0)
        return area > 9000 ? 11 : 0
      })
  }, [assets, size, currency])

  return (
    <div ref={wrapRef} className="w-full">
      <svg ref={ref} />
    </div>
  )
}
