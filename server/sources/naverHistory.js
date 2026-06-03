// 자산군 장기 사이클 인덱스 — 최대 10년(월별).
//   주식: 네이버 월봉(~10년), 금속·원자재: 야후 월봉(10년), 코인: 코인게코(최대 1년).
//   각 자산군을 '자기 데이터 시작월 = 100' 으로 리베이스한 시총가중 성과 인덱스.
//   (10년 성장폭이 커서 프론트는 로그축 사용)
import { resolveCode } from './naver.js'
import { fetchYahooMonthly } from './yahooChart.js'

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const MONTHS = 120 // 10년

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
  if (!res.ok) throw new Error(`naver hist ${res.status}`)
  return res.json()
}

async function cgJson(path) {
  const key = process.env.COINGECKO_API_KEY || ''
  const headers = { Accept: 'application/json', 'User-Agent': UA }
  if (key) headers['x-cg-demo-api-key'] = key
  const res = await fetch(`https://api.coingecko.com/api/v3/${path}`, {
    headers,
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`coingecko ${res.status}`)
  return res.json()
}

// 기준월 라벨 (MONTHS+1개, 과거 → 현재). nowYM = 'YYYY-MM'
function monthLabels(nowYM) {
  const [y, m] = nowYM.split('-').map(Number)
  const out = []
  for (let i = MONTHS; i >= 0; i--) {
    const d = m - 1 - i
    const yy = y + Math.floor(d / 12)
    const mm = ((d % 12) + 12) % 12
    out.push(`${yy}-${String(mm + 1).padStart(2, '0')}`)
  }
  return out
}

// 주식 월봉 → { 'YYYY-MM': 종가 } (최대 ~10년)
async function stockMonthly(stock) {
  const ref = await resolveCode(stock)
  if (!ref) return null
  const url = ref.domestic
    ? `https://api.stock.naver.com/chart/domestic/item/${ref.code}?periodType=monthCandle&count=130`
    : `https://api.stock.naver.com/chart/foreign/item/${ref.code}?periodType=monthCandle&count=130`
  try {
    const j = await getJson(url)
    const infos = Array.isArray(j) ? j : j?.priceInfos || []
    const out = {}
    for (const x of infos) {
      const t = String(x.localDate || '')
      if (t.length < 6) continue
      const key = `${t.slice(0, 4)}-${t.slice(4, 6)}`
      const close = Number(String(x.closePrice).replace(/,/g, ''))
      if (Number.isFinite(close) && close > 0) out[key] = close
    }
    return out
  } catch {
    return null
  }
}

// CoinGecko 일별([ms, price]) → { 'YYYY-MM': 그 달 마지막 가격 }
function cgPricesToMonthly(prices) {
  const byMonth = {}
  for (const [ms, price] of prices || []) {
    const d = new Date(ms)
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    if (Number.isFinite(price) && price > 0) byMonth[key] = price
  }
  return byMonth
}

// 시총가중 클래스 인덱스 — 자기 데이터 시작월(=커버리지 50% 도달)을 100 으로 리베이스.
//   데이터 시작 이전 라벨은 null (선이 그 지점부터 시작). constituents: [{ weight, monthly }]
function classIndex(labels, constituents) {
  const cons = constituents.filter((c) => c.monthly && Object.keys(c.monthly).length && c.weight > 0)
  const totW = cons.reduce((s, c) => s + c.weight, 0)
  if (!cons.length || totW <= 0) return labels.map(() => null)
  let m0 = null
  for (const ym of labels) {
    const cov = cons.filter((c) => c.monthly[ym] > 0).reduce((s, c) => s + c.weight, 0)
    if (cov >= totW * 0.5) {
      m0 = ym
      break
    }
  }
  if (!m0) return labels.map(() => null)
  const valid = cons.filter((c) => c.monthly[m0] > 0)
  return labels.map((ym) => {
    if (ym < m0) return null
    let acc = 0
    let w = 0
    for (const c of valid) {
      const cur = c.monthly[ym]
      if (Number.isFinite(cur) && cur > 0) {
        acc += c.weight * (cur / c.monthly[m0])
        w += c.weight
      }
    }
    return w > 0 ? (acc / w) * 100 : null
  })
}

// 코인 실측 월별 — 시총 상위 6코인 market_chart(365일, 무료 최대) 시총가중. 실패 시 null.
async function cryptoMonthlyReal(labels) {
  let markets
  try {
    markets = await cgJson(
      'coins/markets?vs_currency=usd&order=market_cap_desc&per_page=6&page=1&sparkline=false'
    )
  } catch {
    return null
  }
  if (!Array.isArray(markets) || !markets.length) return null
  const charts = await Promise.all(
    markets.map((c) =>
      cgJson(`coins/${c.id}/market_chart?vs_currency=usd&days=365&interval=daily`)
        .then((j) => cgPricesToMonthly(j.prices))
        .catch(() => null)
    )
  )
  const constituents = markets
    .map((c, i) => ({ weight: c.market_cap || 0, monthly: charts[i] }))
    .filter((c) => c.monthly && c.weight > 0)
  if (!constituents.length) return null
  const idx = classIndex(labels, constituents)
  return idx.some((v) => v != null) ? idx : null
}

// 코인 폴백 — 시총가중 기간수익률(1m/3m/6m/1y)로 인덱스 환산 (1년 전 = 100).
function cryptoIndex(labels, r) {
  const idx = labels.map(() => null)
  const last = labels.length - 1
  const i0 = last - 12 // 1년 전
  if (i0 < 0) return idx
  const now = 100 * (1 + (r.y1 ?? 0) / 100)
  idx[i0] = 100
  idx[last] = now
  const set = (offset, ret) => {
    if (!Number.isFinite(ret)) return
    const pos = last - offset
    if (pos > i0 && pos < last) idx[pos] = now / (1 + ret / 100)
  }
  set(6, r.m6)
  set(3, r.m3)
  set(1, r.m1)
  return idx
}

// assets: cache.assets. nowYM: 'YYYY-MM'
export async function buildClassSeries(assets, stocks, metals, commodities, nowYM) {
  const labels = monthLabels(nowYM)
  const byCat = (cat) => assets.filter((a) => a.category === cat)
  const capW = (arr, field) => {
    let w = 0
    let mc = 0
    for (const a of arr) {
      if (Number.isFinite(a[field])) {
        w += a.marketCap * a[field]
        mc += a.marketCap
      }
    }
    return mc ? w / mc : null
  }
  const wOf = (sym) => assets.find((a) => a.symbol === sym)?.marketCap || 0

  // 주식: 시총 상위 12 (네이버 월봉)
  const topStocks = byCat('stock').sort((a, b) => b.marketCap - a.marketCap).slice(0, 12)
  const stockDefs = stocks.filter((s) => topStocks.some((a) => a.symbol === s.symbol))
  const stockMonths = await Promise.all(stockDefs.map((s) => stockMonthly(s)))
  const stockConst = stockDefs.map((s, i) => ({ weight: wOf(s.symbol), monthly: stockMonths[i] }))

  // 금속·원자재: 야후 10년 월봉 (야후 심볼 있는 것만)
  const metalSyms = metals.filter((m) => m.yahoo)
  const comSyms = commodities.filter((c) => c.yahoo)
  const ymon = await fetchYahooMonthly([
    ...metalSyms.map((m) => m.yahoo),
    ...comSyms.map((c) => c.yahoo),
  ])
  const metalConst = metalSyms.map((m) => ({ weight: wOf(m.symbol), monthly: ymon[m.yahoo] }))
  const comConst = comSyms.map((c) => ({ weight: wOf(c.symbol), monthly: ymon[c.yahoo] }))

  // 코인: CoinGecko 실측(최대 1년) → 실패 시 기간수익률 환산
  let crypto = await cryptoMonthlyReal(labels).catch(() => null)
  let cryptoSource = 'coingecko-monthly'
  if (!crypto) {
    const cr = byCat('crypto')
    crypto = cryptoIndex(labels, {
      m1: capW(cr, 'change1m'),
      m3: capW(cr, 'change3m'),
      m6: capW(cr, 'change6m'),
      y1: capW(cr, 'change1y'),
    })
    cryptoSource = 'returns-fallback'
  }

  return {
    months: labels,
    cryptoSource,
    series: {
      stock: classIndex(labels, stockConst),
      metal: classIndex(labels, metalConst),
      commodity: classIndex(labels, comConst),
      crypto,
    },
  }
}
