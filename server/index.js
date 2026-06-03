import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 의존성 없는 .env 로더 (있으면 KEY=VALUE 를 process.env 로)
;(() => {
  try {
    const txt = fs.readFileSync('.env', 'utf8')
    for (const line of txt.split('\n')) {
      const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/)
      if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
      }
    }
  } catch {
    /* .env 없음 — 무시 */
  }
})()

import { stocks } from './data/stocks.js'
import { metals, OZ_PER_TONNE } from './data/metals.js'
import { commodities } from './data/commodities.js'
import { macro } from './data/macro.js'
import { cryptoFallback } from './data/crypto.js'
import { realEstate } from './data/realestate.js'
import { estChange } from './data/changes.js'
import { fetchCrypto } from './sources/coingecko.js'
import { fetchStooqPrices } from './sources/stooq.js'
import { fetchYahooQuotes, fetchFxRates, fetchYahooRangeChanges } from './sources/yahoo.js'
import { fetchFmpQuotes, fmpEnabled } from './sources/fmp.js'
import {
  fetchNaverStocks,
  fetchNaverUsdKrw,
  fetchNaverChanges,
  fetchNaverCrypto,
} from './sources/naver.js'
import { fetchNaverRates, fetchNaverSpotPrices, fetchNaverCandleChanges } from './sources/naverRates.js'
import { buildClassSeries } from './sources/naverHistory.js'
import { fetchYahooCommodities } from './sources/yahooChart.js'
import { pctChange, resolveSecurity } from './resolve.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = process.env.API_PORT || 8787
const REFRESH_MS = 3 * 60 * 1000 // 3분
const PROD = process.env.NODE_ENV === 'production'

// ── 메모리 캐시 ──────────────────────────────────────────────
const cache = {
  assets: [],
  updatedAt: null,
  sources: { yahoo: 'pending', crypto: 'pending', stooq: 'pending' },
  rates: null, // 실시간 채권 금리 + 기준금리 (네이버)
  classSeries: null, // 자산군 월별 사이클 인덱스 (배경 캐시)
}

// 직전 가격 스냅샷 — Stooq 폴백 경로의 24h 변동률 근사 계산용
let priceSnapshot = {}

// 기간 변동률 실시간 캐시 (Yahoo) — 값이 거의 안 변하므로 30분마다만 갱신
let liveChanges = { m1: {}, m3: {}, m6: {}, y1: {} }
let lastHistFetch = 0
const HIST_TTL = 30 * 60 * 1000

// 네이버 일봉 기반 실제 기간 변동률 (30분 캐시, 백그라운드)
let naverChanges = {}
let lastNvChg = 0
function maybeRefreshNaverChanges() {
  const now = Date.now()
  if (now - lastNvChg < HIST_TTL && Object.keys(naverChanges).length) return
  lastNvChg = now
  fetchNaverChanges(stocks)
    .then((m) => {
      if (Object.keys(m).length) {
        naverChanges = m
        console.log(`[naver-chg] ${Object.keys(m).length} 종목 실제 기간변동률 갱신`)
      }
    })
    .catch(() => {})
}

// 네이버 일봉 기반 기간 변동률 — 금속+원자재 공용 (30분 캐시, 백그라운드)
let naverCandleChanges = {}
let lastCandleChg = 0
function maybeRefreshCandleChanges() {
  const now = Date.now()
  if (now - lastCandleChg < HIST_TTL && Object.keys(naverCandleChanges).length) return
  lastCandleChg = now
  fetchNaverCandleChanges([...metals, ...commodities])
    .then((m) => {
      if (Object.keys(m).length) {
        naverCandleChanges = m
        console.log(`[candle-chg] ${Object.keys(m).length} 금속·원자재 실제 기간변동률 갱신`)
      }
    })
    .catch(() => {})
}

// 야후 원자재(곡물·소프트·산업금속) 실시간 가격+기간변동률 (30분 캐시, 백그라운드)
let yahooCommodities = {}
let lastYahooCom = 0
function maybeRefreshYahooCommodities() {
  const now = Date.now()
  if (now - lastYahooCom < HIST_TTL && Object.keys(yahooCommodities).length) return
  lastYahooCom = now
  fetchYahooCommodities(commodities)
    .then((m) => {
      if (Object.keys(m).length) {
        yahooCommodities = m
        console.log(`[yahoo-com] ${Object.keys(m).length} 원자재 야후 실시간 갱신`)
      }
    })
    .catch(() => {})
}

// 자산군 월별 사이클 인덱스 — 월 단위라 자주 안 변함 → 6시간 캐시, 백그라운드
let lastClassSeries = 0
const CLASS_TTL = 6 * 60 * 60 * 1000
function maybeRefreshClassSeries() {
  const now = Date.now()
  if (now - lastClassSeries < CLASS_TTL && cache.classSeries) return
  if (!cache.assets.length) return // 자산 채워진 후에만
  lastClassSeries = now
  const nowYM = new Date().toISOString().slice(0, 7)
  buildClassSeries(cache.assets, stocks, metals, commodities, nowYM)
    .then((s) => {
      cache.classSeries = s
      console.log(`[class-series] 자산군 월별 사이클 인덱스 갱신 (${s.months.length}개월, crypto:${s.cryptoSource})`)
    })
    .catch(() => {})
}

// 1·3·6개월/1년 변동률을 백그라운드로 갱신 (메인 refresh를 블로킹하지 않음)
function maybeRefreshHistory(yahooSymbols) {
  const now = Date.now()
  if (now - lastHistFetch < HIST_TTL && Object.keys(liveChanges.m6).length) return
  lastHistFetch = now
  ;(async () => {
    const [m1, m3, m6, y1] = await Promise.all([
      fetchYahooRangeChanges(yahooSymbols, '1mo').catch(() => ({})),
      fetchYahooRangeChanges(yahooSymbols, '3mo').catch(() => ({})),
      fetchYahooRangeChanges(yahooSymbols, '6mo').catch(() => ({})),
      fetchYahooRangeChanges(yahooSymbols, '1y').catch(() => ({})),
    ])
    if (Object.keys(m1).length) liveChanges.m1 = m1
    if (Object.keys(m3).length) liveChanges.m3 = m3
    if (Object.keys(m6).length) liveChanges.m6 = m6
    if (Object.keys(y1).length) liveChanges.y1 = y1
    const got = Object.keys(m6).length
    if (got) console.log(`[history] ${got} symbols 기간 변동률 갱신`)
  })()
}

// 자산 → 브라우저에서 볼 수 있는 외부 페이지 링크
function buildLink(a, naver) {
  const gsearch = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`
  if (a.category === 'stock') {
    const ne = naver && naver[a.symbol]
    if (ne && ne.naverCode) {
      const seg = ne.naverDomestic ? 'domestic' : 'worldstock'
      return `https://m.stock.naver.com/${seg}/stock/${ne.naverCode}/total`
    }
    return gsearch(`${a.name} 주가`)
  }
  if (a.category === 'crypto') {
    // CoinGecko 자산 id는 정식 슬러그(crypto:bitcoin) → 코인 페이지
    if (a.source === 'coingecko' && a.id.startsWith('crypto:')) {
      return `https://www.coingecko.com/en/coins/${a.id.slice('crypto:'.length)}`
    }
    return `https://www.coingecko.com/en/search?query=${encodeURIComponent(a.symbol)}`
  }
  if (a.category === 'metal' || a.category === 'commodity') return gsearch(`${a.name} 시세`)
  return null // 부동산(추정 총액)은 개별 페이지 없음
}

async function refresh() {
  const assets = []
  const sources = {
    naver: 'ok',
    fmp: fmpEnabled() ? 'ok' : 'off',
    yahoo: 'ok',
    crypto: 'ok',
    stooq: 'ok',
    metal: 'pending',
  }

  // 1) Yahoo 실시간 시세 (주식) — 비공식, 실패 시 폴백
  const yahooSymbols = [...stocks.map((s) => s.yahoo || s.symbol)]
  maybeRefreshHistory(yahooSymbols) // Yahoo 기간 변동률 백그라운드 갱신 (비블로킹)
  maybeRefreshNaverChanges() // 네이버 주식 실제 기간 변동률 백그라운드 갱신 (비블로킹)
  maybeRefreshCandleChanges() // 네이버 금속·원자재 실제 기간 변동률 백그라운드 갱신 (비블로킹)
  maybeRefreshYahooCommodities() // 야후 원자재(곡물·소프트·산업금속) 백그라운드 갱신 (비블로킹)

  // 1-b) FMP (API 키가 있을 때만) — 주식 시총 최우선 소스
  let fmp = {}
  if (fmpEnabled()) {
    try {
      const fmpSyms = [...stocks.map((s) => s.fmp || s.yahoo || s.symbol)]
      fmp = await fetchFmpQuotes(fmpSyms)
      if (Object.keys(fmp).length === 0) sources.fmp = 'fallback'
    } catch {
      sources.fmp = 'fallback'
    }
  }

  let quotes = {}
  let fx = { USD: 1 }
  try {
    quotes = await fetchYahooQuotes(yahooSymbols)
    if (Object.keys(quotes).length === 0) {
      sources.yahoo = 'fallback'
    } else {
      const currencies = Object.values(quotes).map((q) => q.currency)
      fx = await fetchFxRates(currencies)
    }
  } catch {
    sources.yahoo = 'fallback'
  }

  // 1-c) 네이버 — 모든 주식(한국·미국·해외) 시총. 시총은 KRW로 받아 USD 환산.
  let naver = {}
  try {
    // KRW→USD 환율 (네이버) — 모든 종목 환산에 필요
    if (!Number.isFinite(fx.KRW)) {
      const usdPerKrw = await fetchNaverUsdKrw()
      if (Number.isFinite(usdPerKrw)) fx.KRW = usdPerKrw
    }
    naver = await fetchNaverStocks(stocks)
    if (Object.keys(naver).length === 0) sources.naver = 'fallback'
  } catch {
    sources.naver = 'fallback'
  }

  // 2) Stooq 가격 (Yahoo 폴백용 + 금속) — 주식/금속 심볼
  const stooqSymbols = [
    ...stocks.filter((s) => s.stooqSymbol).map((s) => s.stooqSymbol),
    ...metals.filter((m) => m.stooqSymbol).map((m) => m.stooqSymbol),
  ]
  let prices = {}
  try {
    prices = await fetchStooqPrices(stooqSymbols)
    if (Object.keys(prices).length === 0) sources.stooq = 'fallback'
  } catch {
    sources.stooq = 'fallback'
  }

  // 2-b) 네이버 실시간 현물 시세 — 금속(금/은/백금/팔라듐) + 원자재(원유/가스/구리)
  let naverMetals = {}
  let naverCommodityPrices = {}
  try {
    naverMetals = await fetchNaverSpotPrices(metals)
  } catch {
    /* stooq/fallback 사용 */
  }
  try {
    naverCommodityPrices = await fetchNaverSpotPrices(commodities)
  } catch {
    /* estValue 추정치 사용 */
  }

  // 3) 주식
  for (const s of stocks) {
    const r = resolveSecurity(s, 'stock', { naver, fmp, quotes, fx, stooq: prices }, priceSnapshot)
    const ys = s.yahoo || s.symbol
    const nc = naverChanges[s.symbol] || {} // 네이버 일봉 실제 변동률 우선
    assets.push({
      id: r.id, symbol: s.symbol, name: s.name, category: 'stock',
      country: s.country, sector: s.sector,
      price: r.price, marketCap: r.marketCap,
      change24h: Number.isFinite(nc.c24h) ? nc.c24h : r.change24h,
      change1m: Number.isFinite(nc.c1m) ? nc.c1m : liveChanges.m1[ys] ?? null,
      change3m: Number.isFinite(nc.c3m) ? nc.c3m : liveChanges.m3[ys] ?? null,
      change6m: Number.isFinite(nc.c6m) ? nc.c6m : liveChanges.m6[ys] ?? null,
      change1y: Number.isFinite(nc.c1y) ? nc.c1y : liveChanges.y1[ys] ?? null,
      image: null, live: r.live, source: r.source,
    })
    if (r.live && Number.isFinite(r.price)) priceSnapshot[r.id] = r.price
  }

  // 5) 금속 — 네이버 실시간(USD/oz) → Stooq → 추정 순
  let metalNaverHit = 0
  for (const m of metals) {
    const nm = naverMetals[m.symbol] // { priceUsd, change24h } | undefined
    const stooqPrice = m.stooqSymbol ? prices[m.stooqSymbol.toLowerCase()] : undefined
    const naverPrice = Number.isFinite(nm?.priceUsd) ? nm.priceUsd : undefined
    const price = naverPrice ?? (Number.isFinite(stooqPrice) ? stooqPrice : m.fallbackPrice)
    const live = naverPrice !== undefined || Number.isFinite(stooqPrice)
    const source = naverPrice !== undefined ? 'naver' : Number.isFinite(stooqPrice) ? 'stooq' : 'estimate'
    if (naverPrice !== undefined) metalNaverHit++
    const mc = naverCandleChanges[m.symbol] || {} // 일봉 기반 실제 기간 변동률
    const marketCap = price * m.aboveGroundTonnes * OZ_PER_TONNE
    const id = `metal:${m.symbol}`
    assets.push({
      id,
      symbol: m.symbol,
      name: m.name,
      category: 'metal',
      country: m.country,
      sector: 'Precious Metal',
      price,
      marketCap,
      change24h: Number.isFinite(nm?.change24h)
        ? nm.change24h
        : live
          ? pctChange(price, priceSnapshot[id])
          : null,
      change1m: Number.isFinite(mc.c1m) ? mc.c1m : null,
      change3m: Number.isFinite(mc.c3m) ? mc.c3m : null,
      change6m: Number.isFinite(mc.c6m) ? mc.c6m : null,
      change1y: Number.isFinite(mc.c1y) ? mc.c1y : null,
      image: null,
      live,
      source,
    })
    if (live) priceSnapshot[id] = price
  }
  sources.metal = metalNaverHit > 0 ? 'ok' : sources.stooq === 'ok' ? 'ok' : 'fallback'

  // 6) 원자재 — 네이버(원유/가스/구리) → 야후(곡물·소프트·산업금속) → 추정치. 가격으로 생산가치 비례 반영.
  for (const c of commodities) {
    const np = naverCommodityPrices[c.symbol] // 네이버 { priceUsd, change24h }
    const yp = yahooCommodities[c.symbol] // 야후 { priceUsd, change24h, changes }
    let price, source, change24h, periodCh
    if (c.naver && c.basePrice && Number.isFinite(np?.priceUsd)) {
      price = np.priceUsd
      source = 'naver'
      change24h = np.change24h
      periodCh = naverCandleChanges[c.symbol] || {}
    } else if (c.yahoo && c.basePrice && Number.isFinite(yp?.priceUsd)) {
      price = yp.priceUsd
      source = 'yahoo'
      change24h = yp.change24h
      periodCh = yp.changes || {}
    } else {
      source = 'estimate'
      periodCh = {}
    }
    const live = source !== 'estimate'
    const marketCap = live ? c.estValue * (price / c.basePrice) : c.estValue
    assets.push({
      id: `commodity:${c.symbol}`,
      symbol: c.symbol,
      name: c.name,
      category: 'commodity',
      country: c.country,
      sector: 'Commodity',
      // 네이버 원유·가스·구리는 깔끔한 USD 단가 → 표시. 야후 선물은 단위 혼동(센트 등) → 가격 미표시.
      price: source === 'naver' ? price : null,
      marketCap,
      change24h: live && Number.isFinite(change24h) ? change24h : null,
      change1m: Number.isFinite(periodCh.c1m) ? periodCh.c1m : null,
      change3m: Number.isFinite(periodCh.c3m) ? periodCh.c3m : null,
      change6m: Number.isFinite(periodCh.c6m) ? periodCh.c6m : null,
      change1y: Number.isFinite(periodCh.c1y) ? periodCh.c1y : null,
      image: null,
      live,
      source,
      note: c.note,
    })
  }

  // 6-b) 국가별 부동산 (추정 총액 — 거래자산 아님)
  for (const re of realEstate) {
    assets.push({
      id: `realestate:${re.country}`,
      symbol: `RE-${re.country.toUpperCase()}`,
      name: re.name,
      category: 'realestate',
      country: re.country,
      sector: 'Real Estate',
      price: null,
      marketCap: re.value,
      change24h: null,
      image: null,
      live: false,
      source: 'estimate',
      note: '부동산 총액 추정(Savills·각국 통계)',
    })
  }

  // 7) 가상화폐 — CoinGecko(실시간) → 네이버 코인(KRW→USD) → 큐레이션 폴백
  let cryptoAssets = null
  try {
    const crypto = await fetchCrypto()
    if (crypto.length) cryptoAssets = crypto // CoinGecko
  } catch {
    /* 다음 소스 */
  }
  if (!cryptoAssets) {
    try {
      const nc = await fetchNaverCrypto(50)
      if (nc.length && Number.isFinite(fx.KRW)) {
        sources.crypto = 'naver'
        cryptoAssets = nc.map((c) => ({
          id: `crypto:${c.symbol.toLowerCase()}`,
          symbol: c.symbol,
          name: c.name,
          category: 'crypto',
          country: 'crypto',
          sector: 'Cryptocurrency',
          price: Number.isFinite(c.priceKrw) ? c.priceKrw * fx.KRW : null,
          marketCap: c.marketCapKrw * fx.KRW,
          change24h: c.change24h,
          image: null,
          live: true,
          source: 'naver',
        }))
      }
    } catch {
      /* 폴백 */
    }
  }
  if (!cryptoAssets) {
    sources.crypto = 'fallback'
    const prevCrypto = cache.assets.filter((a) => a.category === 'crypto' && a.live)
    cryptoAssets = prevCrypto.length ? prevCrypto : cryptoFallback
  }
  assets.push(...cryptoAssets)

  // 기간 변동률 채우기 — 실시간 값이 없는 자산은 큐레이션 추정치로 폴백
  for (const a of assets) {
    if (!Number.isFinite(a.change24h)) a.change24h = estChange(a.symbol, '24h')
    if (!Number.isFinite(a.change1m)) a.change1m = estChange(a.symbol, '1m')
    if (!Number.isFinite(a.change3m)) a.change3m = estChange(a.symbol, '3m')
    if (!Number.isFinite(a.change6m)) a.change6m = estChange(a.symbol, '6m')
    if (!Number.isFinite(a.change1y)) a.change1y = estChange(a.symbol, '1y')
  }

  // 외부 링크 — 브라우저에서 해당 종목을 볼 수 있는 페이지
  for (const a of assets) a.link = buildLink(a, naver)

  assets.sort((a, b) => b.marketCap - a.marketCap)

  // 기간별 글로벌 시총 순위 변동 (과거시총 = 현재시총 ÷ (1+변동률) 로 기간 전 순위 계산)
  const FIELD = {
    '24h': 'change24h',
    '1m': 'change1m',
    '3m': 'change3m',
    '6m': 'change6m',
    '1y': 'change1y',
  }
  const curRank = new Map()
  assets.forEach((a, i) => {
    curRank.set(a.id, i + 1)
    a.globalRank = i + 1 // 전체 자산 시총 기준 글로벌 순위
  })
  // 부동산 제외 순위 (체크박스 ON 시 사용)
  let exRank = 0
  for (const a of assets) {
    a.globalRankExRE = a.category === 'realestate' ? null : ++exRank
  }
  for (const a of assets) a.rankChange = {}
  for (const [p, f] of Object.entries(FIELD)) {
    const past = assets.map((a) => {
      const chg = a[f]
      const denom = Number.isFinite(chg) ? 1 + chg / 100 : 1
      return { id: a.id, cap: denom > 0 ? a.marketCap / denom : a.marketCap }
    })
    past.sort((x, y) => y.cap - x.cap)
    const pastRank = new Map()
    past.forEach((x, i) => pastRank.set(x.id, i + 1))
    for (const a of assets) a.rankChange[p] = pastRank.get(a.id) - curRank.get(a.id)
  }

  // 실시간 채권 금리 + 기준금리 (네이버) — 실패 시 직전 값 유지
  try {
    const rates = await fetchNaverRates()
    if (rates.bonds.length) cache.rates = rates
  } catch {
    /* 직전 cache.rates 유지 */
  }

  cache.assets = assets
  cache.usdKrw = Number.isFinite(fx.KRW) && fx.KRW > 0 ? 1 / fx.KRW : null // 실시간 KRW per USD
  cache.updatedAt = new Date().toISOString()
  cache.sources = sources
  maybeRefreshClassSeries() // 자산군 월별 사이클 인덱스 (배경, 비블로킹)
  const liveCount = assets.filter((a) => a.live).length
  console.log(
    `[refresh] ${assets.length} assets (${liveCount} live) | ` +
      `naver:${sources.naver} fmp:${sources.fmp} yahoo:${sources.yahoo} crypto:${sources.crypto} stooq:${sources.stooq} metal:${sources.metal} @ ${cache.updatedAt}`
  )
}

// ── Express ──────────────────────────────────────────────────
const app = express()

app.get('/api/assets', (req, res) => {
  const { category, q } = req.query
  let assets = cache.assets
  if (category && category !== 'all') {
    assets = assets.filter((a) => a.category === category)
  }
  if (q) {
    const needle = q.toLowerCase()
    assets = assets.filter(
      (a) =>
        a.name.toLowerCase().includes(needle) ||
        a.symbol.toLowerCase().includes(needle)
    )
  }
  res.json({
    updatedAt: cache.updatedAt,
    sources: cache.sources,
    count: assets.length,
    assets,
  })
})

app.get('/api/summary', (req, res) => {
  const byCat = {}
  let total = 0
  for (const a of cache.assets) {
    byCat[a.category] = (byCat[a.category] || 0) + a.marketCap
    total += a.marketCap
  }
  res.json({
    updatedAt: cache.updatedAt,
    sources: cache.sources,
    usdKrw: cache.usdKrw || null,
    total,
    byCategory: byCat,
    assetCount: cache.assets.length,
  })
})

// 자산군별 24h 자금 흐름 추정 (netFlow ≈ Σ 시총 × 24h변동률/100 = 24h 시총 변화액)
app.get('/api/flows', (req, res) => {
  const FIELD = {
    '24h': 'change24h',
    '1m': 'change1m',
    '3m': 'change3m',
    '6m': 'change6m',
    '1y': 'change1y',
  }
  const period = FIELD[req.query.period] ? req.query.period : '24h'
  const field = FIELD[period]
  const cats = {}
  const countries = {}
  let total = 0
  for (const a of cache.assets) {
    if (a.category === 'realestate') continue // 자금 흐름은 거래자산 기준
    const chg = a[field]
    // 자산군별
    const c =
      cats[a.category] ||
      (cats[a.category] = { category: a.category, marketCap: 0, netFlow: 0, hasFlow: false })
    c.marketCap += a.marketCap
    total += a.marketCap
    if (Number.isFinite(chg)) {
      c.netFlow += a.marketCap * (chg / 100)
      c.hasFlow = true
    }
    // 국가별 (실제 국가만 — 가상화폐/글로벌 제외)
    if (a.country && a.country !== 'crypto' && a.country !== 'world') {
      const k =
        countries[a.country] ||
        (countries[a.country] = { country: a.country, marketCap: 0, netFlow: 0, hasFlow: false })
      k.marketCap += a.marketCap
      if (Number.isFinite(chg)) {
        k.netFlow += a.marketCap * (chg / 100)
        k.hasFlow = true
      }
    }
  }
  res.json({
    updatedAt: cache.updatedAt,
    sources: cache.sources,
    period,
    total,
    categories: Object.values(cats),
    countries: Object.values(countries),
  })
})

// 기간별 자금 흐름 시계열 — 국가/자산군별로 4개 기간의 netFlow + 가중평균 변동률(pct)
app.get('/api/flow-series', (req, res) => {
  const PERIODS = [
    ['24h', 'change24h'],
    ['1m', 'change1m'],
    ['3m', 'change3m'],
    ['6m', 'change6m'],
    ['1y', 'change1y'],
  ]
  const periods = PERIODS.map((p) => p[0])
  const acc = {}
  const catAcc = {}
  const bump = (store, id, a) => {
    const o = store[id] || (store[id] = { id, marketCap: 0, flow: {}, capW: {} })
    o.marketCap += a.marketCap
    for (const [p, f] of PERIODS) {
      const v = a[f]
      if (Number.isFinite(v)) {
        o.flow[p] = (o.flow[p] || 0) + a.marketCap * (v / 100)
        o.capW[p] = (o.capW[p] || 0) + a.marketCap
      }
    }
  }
  for (const a of cache.assets) {
    if (a.category === 'realestate') continue // 흐름 차트는 거래자산 기준
    bump(catAcc, a.category, a)
    if (a.country && a.country !== 'crypto' && a.country !== 'world') bump(acc, a.country, a)
  }
  const shape = (o, keyName) => ({
    [keyName]: o.id,
    marketCap: o.marketCap,
    netFlow: Object.fromEntries(periods.map((p) => [p, o.flow[p] || 0])),
    pct: Object.fromEntries(periods.map((p) => [p, o.capW[p] ? (o.flow[p] / o.capW[p]) * 100 : null])),
  })
  res.json({
    updatedAt: cache.updatedAt,
    periods,
    countries: Object.values(acc).map((o) => shape(o, 'country')),
    categories: Object.values(catAcc).map((o) => shape(o, 'category')),
  })
})

app.get('/api/macro', (req, res) => {
  res.json({
    note: '자산 클래스 단위 추정 규모 (참고용). 메인 시총 집계와 별개.',
    assets: macro,
  })
})

app.get('/api/rates', (req, res) => {
  res.json(
    cache.rates || { bonds: [], policy: [], updatedAt: null }
  )
})

app.get('/api/class-series', (req, res) => {
  res.json(cache.classSeries || { months: [], series: {} })
})

app.get('/api/health', (req, res) => {
  res.json({ ok: true, updatedAt: cache.updatedAt, sources: cache.sources })
})

// 프로덕션: 빌드된 프론트엔드 서빙
if (PROD) {
  const dist = path.join(__dirname, '..', 'dist')
  app.use(express.static(dist))
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.listen(PORT, async () => {
  console.log(`🌍 Global Money Tracker API → http://localhost:${PORT}`)
  await refresh()
  setInterval(refresh, REFRESH_MS)
})
