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
import { metals } from './data/metals.js'
import { commodities } from './data/commodities.js'
import { macro } from './data/macro.js'
import { fetchYahooRangeChanges } from './sources/yahoo.js'
import { fetchNaverChanges } from './sources/naver.js'
import { fetchNaverCandleChanges } from './sources/naverRates.js'
import { buildClassSeries } from './sources/naverHistory.js'
import { fetchYahooCommodities } from './sources/yahooChart.js'
import {
  runRefresh,
  assetsPayload,
  summaryPayload,
  flowsPayload,
  flowSeriesPayload,
} from './core.js'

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

async function refresh() {
  // 백그라운드 보조 데이터 (비블로킹)
  maybeRefreshHistory([...stocks.map((s) => s.yahoo || s.symbol)])
  maybeRefreshNaverChanges()
  maybeRefreshCandleChanges()
  maybeRefreshYahooCommodities()

  const { assets, sources, usdKrw, rates } = await runRefresh({
    priceSnapshot,
    liveChanges,
    naverChanges,
    naverCandleChanges,
    yahooCommodities,
    prevCrypto: cache.assets.filter((a) => a.category === 'crypto' && a.live),
  })

  cache.assets = assets
  cache.usdKrw = usdKrw
  if (rates) cache.rates = rates // 실패 시 직전 값 유지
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

app.get('/api/assets', (req, res) => res.json(assetsPayload(cache, req.query)))
app.get('/api/summary', (req, res) => res.json(summaryPayload(cache)))
app.get('/api/flows', (req, res) => res.json(flowsPayload(cache, req.query.period)))
app.get('/api/flow-series', (req, res) => res.json(flowSeriesPayload(cache)))

app.get('/api/macro', (req, res) => {
  res.json({
    note: '자산 클래스 단위 추정 규모 (참고용). 메인 시총 집계와 별개.',
    assets: macro,
  })
})

app.get('/api/rates', (req, res) => {
  res.json(cache.rates || { bonds: [], policy: [], updatedAt: null })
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
