import { useEffect, useRef } from 'react'
import * as d3 from 'd3'
import { CATEGORY_META, categoryColor, formatUSD } from '../utils/format.js'

export default function DonutChart({ byCategory, total, currency }) {
  const ref = useRef(null)

  useEffect(() => {
    if (!byCategory) return
    const entries = Object.entries(byCategory).filter(([, v]) => v > 0)
    const size = 220
    const radius = size / 2
    const svg = d3.select(ref.current)
    svg.selectAll('*').remove()
    svg.attr('viewBox', `0 0 ${size} ${size}`).attr('width', size).attr('height', size)

    const g = svg.append('g').attr('transform', `translate(${radius},${radius})`)

    const pie = d3.pie().value((d) => d[1]).sort(null)
    const arc = d3.arc().innerRadius(radius * 0.62).outerRadius(radius * 0.98)

    g.selectAll('path')
      .data(pie(entries))
      .join('path')
      .attr('d', arc)
      .attr('fill', (d) => categoryColor(d.data[0]))
      .attr('stroke', '#0a0e17')
      .attr('stroke-width', 2)
      .append('title')
      .text((d) => `${CATEGORY_META[d.data[0]]?.label}: ${formatUSD(d.data[1])}`)

    g.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '-0.2em')
      .attr('fill', '#94a3b8')
      .attr('font-size', 11)
      .text('총 시가총액')

    g.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '1.1em')
      .attr('fill', '#e6ebf5')
      .attr('font-size', 17)
      .attr('font-weight', 700)
      .text(formatUSD(total))
  }, [byCategory, total, currency])

  return <svg ref={ref} />
}
