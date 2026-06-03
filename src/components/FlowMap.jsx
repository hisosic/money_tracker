import { useEffect, useRef, useState } from 'react'
import { CATEGORY_META, CHANGE_FIELD, PERIOD_LABEL, formatUSD, formatPct } from '../utils/format.js'

const CATS = ['stock', 'crypto', 'metal', 'commodity']
const MAX_TOP = 10 // 확장 시 상위 개수
const signUSD = (n) => (n < 0 ? '-' : '+') + formatUSD(Math.abs(n))

// 자금 흐름 (허브) — 2단계 방사형:
//   글로벌 자본(중앙) → 자산군(내링) → 자산군별 상위 종목(외링)
// 자산군 노드 클릭 → 상위 10개로 확장 / 노드 호버 → 시총·변동률 툴팁.
export default function FlowMap({ period = '6m' }) {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)
  const dataRef = useRef({ cats: [], total: 0 })
  const partRef = useRef({})
  const nodesRef = useRef([]) // 히트테스트용 노드 위치 (매 프레임 갱신)
  const expandedRef = useRef(null)
  const [expanded, setExpanded] = useState(null)
  const [hover, setHover] = useState(null) // { mx, my, lines:[{t,c}] }
  const [live, setLive] = useState(false)

  useEffect(() => {
    expandedRef.current = expanded
  }, [expanded])

  useEffect(() => {
    let alive = true
    const f = CHANGE_FIELD[period] || 'change24h'
    const load = () =>
      fetch('/api/assets')
        .then((r) => r.json())
        .then((j) => {
          if (!alive) return
          const assets = (j.assets || []).filter((a) => a.category !== 'realestate')
          let total = 0
          const cats = CATS.map((key) => {
            const items = assets
              .filter((a) => a.category === key)
              .sort((a, b) => b.marketCap - a.marketCap)
            const marketCap = items.reduce((s, a) => s + (a.marketCap || 0), 0)
            total += marketCap
            let netFlow = 0
            for (const a of items) if (Number.isFinite(a[f])) netFlow += a.marketCap * (a[f] / 100)
            const top = items.slice(0, MAX_TOP).map((a) => ({
              symbol: a.symbol,
              name: a.name,
              marketCap: a.marketCap,
              chg: Number.isFinite(a[f]) ? a[f] : null,
              netFlow: Number.isFinite(a[f]) ? a.marketCap * (a[f] / 100) : 0,
            }))
            return { key, marketCap, netFlow, top, count: items.length }
          }).filter((c) => c.marketCap > 0)
          dataRef.current = { cats, total }
          setLive(cats.some((c) => Math.abs(c.netFlow) > 0))
        })
        .catch(() => {})
    load()
    const id = setInterval(load, 60_000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [period])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    let W = 900
    const H = 560
    let raf = 0

    function layout() {
      W = Math.max(320, wrapRef.current.getBoundingClientRect().width)
      canvas.width = W * dpr
      canvas.height = H * dpr
      canvas.style.width = `${W}px`
      canvas.style.height = `${H}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    layout()
    const ro = new ResizeObserver(layout)
    ro.observe(wrapRef.current)
    const store = partRef.current
    const dirColor = (v) => (Math.abs(v) < 1e-6 ? '#64748b' : v > 0 ? '#34d399' : '#fb7185')

    function drawFlow(id, p0, p1, value, ref, baseColor) {
      const cpx = (p0.x + p1.x) / 2 + (ref.x - (p0.x + p1.x) / 2) * 0.12
      const cpy = (p0.y + p1.y) / 2 + (ref.y - (p0.y + p1.y) / 2) * 0.12
      const v = Math.abs(value)
      ctx.strokeStyle = `${baseColor}22`
      ctx.lineWidth = 1 + 2.2 * v
      ctx.beginPath()
      ctx.moveTo(p0.x, p0.y)
      ctx.quadraticCurveTo(cpx, cpy, p1.x, p1.y)
      ctx.stroke()
      const out = value >= 0
      let arr = store[id]
      if (!arr) arr = store[id] = []
      const count = 3 + Math.round(10 * v)
      while (arr.length < count) arr.push({ t: Math.random(), r: 1.2 + Math.random() * 1.6 })
      while (arr.length > count) arr.pop()
      const speed = 0.004 + 0.02 * v
      ctx.fillStyle = baseColor
      ctx.shadowColor = baseColor
      ctx.shadowBlur = 8
      for (const p of arr) {
        p.t += speed
        if (p.t > 1) p.t -= 1
        const tt = out ? p.t : 1 - p.t
        const u = 1 - tt
        const x = u * u * p0.x + 2 * u * tt * cpx + tt * tt * p1.x
        const y = u * u * p0.y + 2 * u * tt * cpy + tt * tt * p1.y
        ctx.globalAlpha = 0.4 + 0.55 * Math.sin(tt * Math.PI)
        ctx.beginPath()
        ctx.arc(x, y, p.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      ctx.shadowBlur = 0
    }

    function frame() {
      const { cats, total } = dataRef.current
      const cx = W / 2
      const cy = H / 2
      const hub = { x: cx, y: cy }
      const R1 = Math.min(W, H) * 0.26
      const R2 = Math.min(W, H) * 0.43
      const n = Math.max(cats.length, 1)
      const maxCap = cats.reduce((m, c) => Math.max(m, c.marketCap), 1)
      ctx.clearRect(0, 0, W, H)
      const nodes = []

      cats.forEach((c, i) => {
        const ang = -Math.PI / 2 + i * ((2 * Math.PI) / n)
        const cnode = { x: cx + Math.cos(ang) * R1, y: cy + Math.sin(ang) * R1 }
        const meta = CATEGORY_META[c.key]
        const catFlowPct = c.marketCap ? c.netFlow / c.marketCap : 0
        const expandedHere = expandedRef.current === c.key
        const k = Math.min(expandedHere ? MAX_TOP : 4, c.top.length)
        const half = ((2 * Math.PI) / n / 2) * (expandedHere ? 0.95 : 0.82)

        for (let j = 0; j < k; j++) {
          const a = c.top[j]
          const t = k === 1 ? 0.5 : j / (k - 1)
          const aang = ang + (t - 0.5) * 2 * half
          const rr = expandedHere && j % 2 ? R2 * 1.12 : R2 // 확장 시 지그재그로 라벨 겹침 완화
          const anode = { x: cx + Math.cos(aang) * rr, y: cy + Math.sin(aang) * rr }
          drawFlow(`${c.key}:${a.symbol}`, cnode, anode, (a.chg || 0) / 100, hub, dirColor(a.netFlow))
          const ar = 4 + 8 * Math.sqrt(a.marketCap / maxCap)
          ctx.beginPath()
          ctx.arc(anode.x, anode.y, ar, 0, Math.PI * 2)
          ctx.fillStyle = `${meta.color}33`
          ctx.fill()
          ctx.lineWidth = 1.3
          ctx.strokeStyle = dirColor(a.netFlow)
          ctx.stroke()
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillStyle = '#cbd5e1'
          ctx.font = '9px sans-serif'
          ctx.fillText(a.symbol.length > 7 ? a.symbol.slice(0, 7) : a.symbol, anode.x, anode.y + ar + 7)
          nodes.push({ x: anode.x, y: anode.y, r: ar + 4, kind: 'asset', a, cat: c.key })
        }

        drawFlow(`hub:${c.key}`, hub, cnode, catFlowPct, hub, dirColor(c.netFlow))
        const r = 14 + 20 * Math.sqrt(c.marketCap / maxCap)
        ctx.beginPath()
        ctx.arc(cnode.x, cnode.y, r, 0, Math.PI * 2)
        ctx.fillStyle = `${meta.color}26`
        ctx.fill()
        ctx.lineWidth = expandedHere ? 3 : 2
        ctx.strokeStyle = meta.color
        ctx.stroke()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = `${Math.round(r * 0.85)}px sans-serif`
        ctx.fillText(meta.emoji, cnode.x, cnode.y + 1)
        ctx.fillStyle = '#e6ebf5'
        ctx.font = '600 12px sans-serif'
        ctx.fillText(meta.label, cnode.x, cnode.y + r + 12)
        ctx.fillStyle = dirColor(c.netFlow)
        ctx.font = '600 10px ui-monospace, monospace'
        ctx.fillText(`${c.netFlow >= 0 ? '▲' : '▼'} ${formatUSD(Math.abs(c.netFlow))}`, cnode.x, cnode.y + r + 26)
        nodes.push({ x: cnode.x, y: cnode.y, r: r + 4, kind: 'cat', c })
      })

      const hg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 38)
      hg.addColorStop(0, 'rgba(96,165,250,0.4)')
      hg.addColorStop(1, 'rgba(96,165,250,0.05)')
      ctx.beginPath()
      ctx.arc(cx, cy, 38, 0, Math.PI * 2)
      ctx.fillStyle = hg
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#60a5fa'
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#cbd5e1'
      ctx.font = '11px sans-serif'
      ctx.fillText('글로벌 자본', cx, cy - 7)
      ctx.fillStyle = '#fff'
      ctx.font = '700 14px ui-monospace, monospace'
      ctx.fillText(formatUSD(total), cx, cy + 11)
      nodes.push({ x: cx, y: cy, r: 38, kind: 'hub', total })

      nodesRef.current = nodes
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  function hitTest(mx, my) {
    const ns = nodesRef.current
    for (let i = ns.length - 1; i >= 0; i--) {
      const dx = mx - ns[i].x
      const dy = my - ns[i].y
      if (dx * dx + dy * dy <= ns[i].r * ns[i].r) return ns[i]
    }
    return null
  }

  function onMove(e) {
    const mx = e.nativeEvent.offsetX
    const my = e.nativeEvent.offsetY
    const hit = hitTest(mx, my)
    if (!hit) {
      setHover(null)
      return
    }
    let lines
    if (hit.kind === 'cat') {
      lines = [
        { t: `${CATEGORY_META[hit.c.key]?.emoji} ${CATEGORY_META[hit.c.key]?.label}`, c: '#e6ebf5', b: true },
        { t: `시총 ${formatUSD(hit.c.marketCap)}`, c: '#94a3b8' },
        { t: `${PERIOD_LABEL[period]} 순흐름 ${signUSD(hit.c.netFlow)}`, c: hit.c.netFlow >= 0 ? '#34d399' : '#fb7185' },
        { t: `종목 ${hit.c.count}개 · 클릭하면 상위 ${MAX_TOP}개 펼침`, c: '#64748b' },
      ]
    } else if (hit.kind === 'asset') {
      lines = [
        { t: hit.a.name, c: '#e6ebf5', b: true },
        { t: `시총 ${formatUSD(hit.a.marketCap)}`, c: '#94a3b8' },
        {
          t: `${PERIOD_LABEL[period]} ${Number.isFinite(hit.a.chg) ? formatPct(hit.a.chg) : '—'}`,
          c: (hit.a.chg || 0) >= 0 ? '#34d399' : '#fb7185',
        },
      ]
    } else {
      lines = [
        { t: '글로벌 자본', c: '#e6ebf5', b: true },
        { t: `총 시총 ${formatUSD(hit.total)}`, c: '#94a3b8' },
      ]
    }
    setHover({ mx, my, lines, pointer: hit.kind === 'cat' })
  }

  function onClick(e) {
    const hit = hitTest(e.nativeEvent.offsetX, e.nativeEvent.offsetY)
    if (hit && hit.kind === 'cat') setExpanded((p) => (p === hit.c.key ? null : hit.c.key))
  }

  const W = wrapRef.current?.clientWidth || 800
  const tipLeft = hover ? Math.max(4, Math.min(hover.mx + 14, W - 210)) : 0

  return (
    <section className="rounded-xl bg-ink-800/40 ring-1 ring-white/5 p-4">
      <div className="flex items-baseline justify-between flex-wrap gap-2 mb-1">
        <h2 className="text-sm font-semibold text-slate-300">💸 자금 흐름 (허브 · 상세)</h2>
        <span className="text-xs text-slate-500">
          글로벌 자본 → 자산군 → 상위 종목 · {PERIOD_LABEL[period]} 기준 ·{' '}
          <span className="text-emerald-400">●</span> 유입 <span className="text-rose-400">●</span> 유출 ·{' '}
          <span className="text-slate-400">자산군 클릭=펼치기</span>
          {expanded && (
            <button onClick={() => setExpanded(null)} className="ml-1 text-blue-300 hover:underline">
              · {CATEGORY_META[expanded]?.label} 접기 ✕
            </button>
          )}
        </span>
      </div>
      <div ref={wrapRef} className="w-full relative">
        <canvas
          ref={canvasRef}
          className="block"
          style={{ cursor: hover?.pointer ? 'pointer' : 'default' }}
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
          onClick={onClick}
        />
        {hover && (
          <div
            className="absolute z-20 pointer-events-none rounded-lg bg-ink-900/95 ring-1 ring-white/15 shadow-xl px-3 py-2 text-xs"
            style={{ left: tipLeft, top: hover.my + 12, maxWidth: 200 }}
          >
            {hover.lines.map((l, i) => (
              <div key={i} className={l.b ? 'font-semibold' : 'tabular'} style={{ color: l.c }}>
                {l.t}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
