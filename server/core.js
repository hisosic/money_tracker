// 공유 코어 — Express 서버(server/index.js)와 Cloudflare Worker(worker/index.js)가 함께 사용.
//   runRefresh(ctx): 자산 데이터 수집·조립 (fetch 기반, 런타임 독립적)
//   *Payload(): API 응답 계산 (캐시 → JSON, 순수 함수)
import { stocks } from './data/stocks.js'
import { metals, OZ_PER_TONNE } from './data/metals.js'
import { commodities } from './data/commodities.js'
import { cryptoFallback } from './data/crypto.js'
import { realEstate } from './data/realestate.js'
import { estChange } from './data/changes.js'
import { fetchCrypto } from './sources/coingecko.js'
import { fetchStooqPrices } from './sources/stooq.js'
import { fetchYahooQuotes, fetchFxRates } from './sources/yahoo.js'
import { fetchFmpQuotes, fmpEnabled } from './sources/fmp.js'
import { fetchNaverStocks, fetchNaverUsdKrw, fetchNaverCrypto } from './sources/naver.js'
import { fetchNaverRates, fetchNaverSpotPrices } from './sources/naverRates.js'
import { pctChange, resolveSecurity } from './resolve.js'

export const PERIOD_FIELD = {
  '24h': 'change24h',
  '1m': 'change1m',
  '3m': 'change3m',
  '6m': 'change6m',
  '1y': 'change1y',
}

// 자산 → 브라우저에서 볼 수 있는 외부 페이지 링크
export function buildLink(a, naver) {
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
    if (a.source === 'coingecko' && a.id.startsWith('crypto:')) {
      return `https://www.coingecko.com/en/coins/${a.id.slice('crypto:'.length)}`
    }
    return `https://www.coingecko.com/en/search?query=${encodeURIComponent(a.symbol)}`
  }
  if (a.category === 'metal' || a.category === 'commodity') return gsearch(`${a.name} 시세`)
  return null // 부동산(추정 총액)은 개별 페이지 없음
}

// 메인 데이터 수집·조립.
//   ctx: {
//     priceSnapshot: {}            — 직전 가격 (24h 근사용, 변경됨)
//     liveChanges: {m1,m3,m6,y1}   — Yahoo 기간 변동률 캐시
//     naverChanges: {}             — 네이버 주식 일봉 기간 변동률
//     naverCandleChanges: {}       — 금속·원자재 일봉 기간 변동률
//     yahooCommodities: {}         — 야후 원자재 가격+변동률
//     prevCrypto: []               — 직전 라이브 코인 (폴백용)
//   }
//   반환: { assets, sources, usdKrw, rates }
export async function runRefresh(ctx = {}) {
  const priceSnapshot = ctx.priceSnapshot || {}
  const liveChanges = ctx.liveChanges || { m1: {}, m3: {}, m6: {}, y1: {} }
  const naverChanges = ctx.naverChanges || {}
  const naverCandleChanges = ctx.naverCandleChanges || {}
  const yahooCommodities = ctx.yahooCommodities || {}
  const prevCrypto = ctx.prevCrypto || []

  const assets = []
  const sources = {
    naver: 'ok',
    fmp: fmpEnabled() ? 'ok' : 'off',
    yahoo: 'ok',
    crypto: 'ok',
    stooq: 'ok',
    metal: 'pending',
  }

  const yahooSymbols = [...stocks.map((s) => s.yahoo || s.symbol)]

  // 1-b) FMP (API 키가 있을 때만)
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

  // 1-c) 네이버 — 모든 주식 시총 (KRW → USD)
  let naver = {}
  try {
    if (!Number.isFinite(fx.KRW)) {
      const usdPerKrw = await fetchNaverUsdKrw()
      if (Number.isFinite(usdPerKrw)) fx.KRW = usdPerKrw
    }
    naver = await fetchNaverStocks(stocks)
    if (Object.keys(naver).length === 0) sources.naver = 'fallback'
  } catch {
    sources.naver = 'fallback'
  }

  // 2) Stooq (Yahoo 폴백 + 금속)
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

  // 2-b) 네이버 현물 — 금속 + 원자재(원유/가스/구리)
  let naverMetals = {}
  let naverCommodityPrices = {}
  try {
    naverMetals = await fetchNaverSpotPrices(metals)
  } catch {
    /* stooq/fallback */
  }
  try {
    naverCommodityPrices = await fetchNaverSpotPrices(commodities)
  } catch {
    /* estValue 추정 */
  }

  // 3) 주식
  for (const s of stocks) {
    const r = resolveSecurity(s, 'stock', { naver, fmp, quotes, fx, stooq: prices }, priceSnapshot)
    const ys = s.yahoo || s.symbol
    const nc = naverChanges[s.symbol] || {}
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

  // 5) 금속 — 네이버 → Stooq → 추정
  let metalNaverHit = 0
  for (const m of metals) {
    const nm = naverMetals[m.symbol]
    const stooqPrice = m.stooqSymbol ? prices[m.stooqSymbol.toLowerCase()] : undefined
    const naverPrice = Number.isFinite(nm?.priceUsd) ? nm.priceUsd : undefined
    const price = naverPrice ?? (Number.isFinite(stooqPrice) ? stooqPrice : m.fallbackPrice)
    const live = naverPrice !== undefined || Number.isFinite(stooqPrice)
    const source = naverPrice !== undefined ? 'naver' : Number.isFinite(stooqPrice) ? 'stooq' : 'estimate'
    if (naverPrice !== undefined) metalNaverHit++
    const mc = naverCandleChanges[m.symbol] || {}
    const marketCap = price * m.aboveGroundTonnes * OZ_PER_TONNE
    const id = `metal:${m.symbol}`
    assets.push({
      id, symbol: m.symbol, name: m.name, category: 'metal',
      country: m.country, sector: 'Precious Metal',
      price, marketCap,
      change24h: Number.isFinite(nm?.change24h)
        ? nm.change24h
        : live
          ? pctChange(price, priceSnapshot[id])
          : null,
      change1m: Number.isFinite(mc.c1m) ? mc.c1m : null,
      change3m: Number.isFinite(mc.c3m) ? mc.c3m : null,
      change6m: Number.isFinite(mc.c6m) ? mc.c6m : null,
      change1y: Number.isFinite(mc.c1y) ? mc.c1y : null,
      image: null, live, source,
    })
    if (live) priceSnapshot[id] = price
  }
  sources.metal = metalNaverHit > 0 ? 'ok' : sources.stooq === 'ok' ? 'ok' : 'fallback'

  // 6) 원자재 — 네이버 → 야후 → 추정 (가격으로 생산가치 비례 반영)
  for (const c of commodities) {
    const np = naverCommodityPrices[c.symbol]
    const yp = yahooCommodities[c.symbol]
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
      symbol: c.symbol, name: c.name, category: 'commodity',
      country: c.country, sector: 'Commodity',
      price: source === 'naver' ? price : null, // 야후 선물은 단위 혼동(센트) → 가격 미표시
      marketCap,
      change24h: live && Number.isFinite(change24h) ? change24h : null,
      change1m: Number.isFinite(periodCh.c1m) ? periodCh.c1m : null,
      change3m: Number.isFinite(periodCh.c3m) ? periodCh.c3m : null,
      change6m: Number.isFinite(periodCh.c6m) ? periodCh.c6m : null,
      change1y: Number.isFinite(periodCh.c1y) ? periodCh.c1y : null,
      image: null, live, source, note: c.note,
    })
  }

  // 6-b) 국가별 부동산 (추정 총액)
  for (const re of realEstate) {
    assets.push({
      id: `realestate:${re.country}`,
      symbol: `RE-${re.country.toUpperCase()}`,
      name: re.name, category: 'realestate',
      country: re.country, sector: 'Real Estate',
      price: null, marketCap: re.value, change24h: null,
      image: null, live: false, source: 'estimate',
      note: '부동산 총액 추정(Savills·각국 통계)',
    })
  }

  // 7) 가상화폐 — CoinGecko → 네이버 코인 → 직전/큐레이션
  let cryptoAssets = null
  try {
    const crypto = await fetchCrypto()
    if (crypto.length) cryptoAssets = crypto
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
          symbol: c.symbol, name: c.name, category: 'crypto',
          country: 'crypto', sector: 'Cryptocurrency',
          price: Number.isFinite(c.priceKrw) ? c.priceKrw * fx.KRW : null,
          marketCap: c.marketCapKrw * fx.KRW,
          change24h: c.change24h,
          image: null, live: true, source: 'naver',
        }))
      }
    } catch {
      /* 폴백 */
    }
  }
  if (!cryptoAssets) {
    sources.crypto = 'fallback'
    cryptoAssets = prevCrypto.length ? prevCrypto : cryptoFallback
  }
  assets.push(...cryptoAssets)

  // 기간 변동률 채우기 — 실시간 값 없으면 큐레이션 추정
  for (const a of assets) {
    if (!Number.isFinite(a.change24h)) a.change24h = estChange(a.symbol, '24h')
    if (!Number.isFinite(a.change1m)) a.change1m = estChange(a.symbol, '1m')
    if (!Number.isFinite(a.change3m)) a.change3m = estChange(a.symbol, '3m')
    if (!Number.isFinite(a.change6m)) a.change6m = estChange(a.symbol, '6m')
    if (!Number.isFinite(a.change1y)) a.change1y = estChange(a.symbol, '1y')
  }

  // 외부 링크
  for (const a of assets) a.link = buildLink(a, naver)

  assets.sort((a, b) => b.marketCap - a.marketCap)

  // 글로벌/부동산제외 순위 + 기간별 순위 변동
  const curRank = new Map()
  assets.forEach((a, i) => {
    curRank.set(a.id, i + 1)
    a.globalRank = i + 1
  })
  let exRank = 0
  for (const a of assets) {
    a.globalRankExRE = a.category === 'realestate' ? null : ++exRank
  }
  for (const a of assets) a.rankChange = {}
  for (const [p, f] of Object.entries(PERIOD_FIELD)) {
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

  // 채권 금리 + 기준금리 (실패 시 null — 호출부가 직전 값 유지)
  let rates = null
  try {
    const r = await fetchNaverRates()
    if (r.bonds.length) rates = r
  } catch {
    /* null */
  }

  const usdKrw = Number.isFinite(fx.KRW) && fx.KRW > 0 ? 1 / fx.KRW : null
  return { assets, sources, usdKrw, rates }
}

// ── API 응답 계산 (순수 함수) ──────────────────────────────────
// cache: { assets, updatedAt, sources, usdKrw }

export function assetsPayload(cache, { category, q } = {}) {
  let assets = cache.assets
  if (category && category !== 'all') assets = assets.filter((a) => a.category === category)
  if (q) {
    const needle = String(q).toLowerCase()
    assets = assets.filter(
      (a) => a.name.toLowerCase().includes(needle) || a.symbol.toLowerCase().includes(needle)
    )
  }
  return { updatedAt: cache.updatedAt, sources: cache.sources, count: assets.length, assets }
}

export function summaryPayload(cache) {
  const byCat = {}
  let total = 0
  for (const a of cache.assets) {
    byCat[a.category] = (byCat[a.category] || 0) + a.marketCap
    total += a.marketCap
  }
  return {
    updatedAt: cache.updatedAt,
    sources: cache.sources,
    usdKrw: cache.usdKrw || null,
    total,
    byCategory: byCat,
    assetCount: cache.assets.length,
  }
}

export function flowsPayload(cache, periodArg) {
  const period = PERIOD_FIELD[periodArg] ? periodArg : '24h'
  const field = PERIOD_FIELD[period]
  const cats = {}
  const countries = {}
  let total = 0
  for (const a of cache.assets) {
    if (a.category === 'realestate') continue
    const chg = a[field]
    const c =
      cats[a.category] ||
      (cats[a.category] = { category: a.category, marketCap: 0, netFlow: 0, hasFlow: false })
    c.marketCap += a.marketCap
    total += a.marketCap
    if (Number.isFinite(chg)) {
      c.netFlow += a.marketCap * (chg / 100)
      c.hasFlow = true
    }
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
  return {
    updatedAt: cache.updatedAt,
    sources: cache.sources,
    period,
    total,
    categories: Object.values(cats),
    countries: Object.values(countries),
  }
}

export function flowSeriesPayload(cache) {
  const PERIODS = Object.entries(PERIOD_FIELD)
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
    if (a.category === 'realestate') continue
    bump(catAcc, a.category, a)
    if (a.country && a.country !== 'crypto' && a.country !== 'world') bump(acc, a.country, a)
  }
  const shape = (o, keyName) => ({
    [keyName]: o.id,
    marketCap: o.marketCap,
    netFlow: Object.fromEntries(periods.map((p) => [p, o.flow[p] || 0])),
    pct: Object.fromEntries(periods.map((p) => [p, o.capW[p] ? (o.flow[p] / o.capW[p]) * 100 : null])),
  })
  return {
    updatedAt: cache.updatedAt,
    periods,
    countries: Object.values(acc).map((o) => shape(o, 'country')),
    categories: Object.values(catAcc).map((o) => shape(o, 'category')),
  }
}
