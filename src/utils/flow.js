// 24h 순흐름(netFlow) 기반으로 '유출 노드 → 유입 노드' 추정 흐름 엣지를 계산.
// 유출 총량을 유입 노드들에 비례 배분하는 bipartite 모델 (추정치).
export function computeFlowEdges(nodes) {
  const sources = []
  const sinks = []
  for (const n of nodes) {
    if (n.netFlow < 0) sources.push({ key: n.key, mag: -n.netFlow })
    else if (n.netFlow > 0) sinks.push({ key: n.key, mag: n.netFlow })
  }
  const totalIn = sinks.reduce((s, n) => s + n.mag, 0)
  const edges = []
  if (sources.length && sinks.length && totalIn > 0) {
    for (const s of sources) {
      for (const k of sinks) {
        const value = s.mag * (k.mag / totalIn)
        if (value > 0) edges.push({ from: s.key, to: k.key, value })
      }
    }
  }
  return edges
}

// 흐름 데이터가 없을 때(오프라인/모멘텀 0) 보여줄 기본 순환 엣지: k0→k1→…→k0
export function ringEdges(keys) {
  const edges = []
  for (let i = 0; i < keys.length; i++) {
    edges.push({ from: keys[i], to: keys[(i + 1) % keys.length], value: 1, baseline: true })
  }
  return edges
}

// 2차 베지에 곡선 위의 점
export function quad(p0, cp, p1, t) {
  const u = 1 - t
  return {
    x: u * u * p0.x + 2 * u * t * cp.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * cp.y + t * t * p1.y,
  }
}

// 두 점의 중점을 기준점(center) 쪽으로 끌어당긴 제어점 → 안쪽으로 휘는 아크
export function controlToward(a, b, center, k = 0.5) {
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  return { x: mx + (center.x - mx) * k, y: my + (center.y - my) * k }
}
