// 네이버 금융 (m.stock.naver.com / api.stock.naver.com) — 한국·미국·해외 주식 통합.
//   국내(6자리)  : m.stock.naver.com/api/stock/{code}/integration  (시총 KRW)
//   해외(reuters): api.stock.naver.com/stock/{reuters}/basic       (시총 valueDesc=KRW환산)
// reuters 코드는 자동완성 API로 동적 해석(캐시). 시총은 전부 KRW로 받아 호출부에서 USD 환산.
// 실패 종목은 빈값 → Yahoo/큐레이션으로 폴백.

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
const HEADERS = { 'user-agent': UA, referer: 'https://m.stock.naver.com/' }

// "447조 4,000억" / "6,833조 3,549억원" / "5,000억 USD" → 숫자(조·억 단위 합산)
export function parseKoreanMoney(s) {
  if (typeof s !== 'string') return null
  const t = s.replace(/[\s,]/g, '')
  let total = 0
  let matched = false
  const jo = t.match(/([\d.]+)조/)
  if (jo) {
    total += parseFloat(jo[1]) * 1e12
    matched = true
  }
  const eok = t.match(/([\d.]+)억/)
  if (eok) {
    total += parseFloat(eok[1]) * 1e8
    matched = true
  }
  if (!matched) {
    const n = parseFloat(t)
    return Number.isFinite(n) ? n : null
  }
  return total
}

async function getJson(url) {
  const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(9000) })
  if (!r.ok) throw new Error(`naver ${r.status}`)
  return r.json()
}

async function pool(items, n, fn) {
  let i = 0
  async function worker() {
    while (i < items.length) {
      const idx = i++
      try {
        await fn(items[idx])
      } catch {
        /* 종목 실패 무시 */
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker))
}

// USD/KRW → 'USD per 1 KRW'
export async function fetchNaverUsdKrw() {
  try {
    const j = await getJson(
      'https://m.stock.naver.com/front-api/marketIndex/prices' +
        '?category=exchange&reutersCode=FX_USDKRW&page=1&pageSize=10'
    )
    const close = j?.result?.[0]?.closePrice
    const krwPerUsd = Number(String(close || '').replace(/,/g, ''))
    return krwPerUsd > 0 ? 1 / krwPerUsd : null
  } catch {
    return null
  }
}

// 종목의 네이버 코드 해석 (캐시). 반환 { code, domestic } | null
const codeCache = new Map()
// Worker(isolate 메모리 비영속)용 — KV에 저장/복원해 자동완성 재해석 호출을 줄인다.
export function seedCodeCache(obj) {
  if (!obj) return
  for (const [k, v] of Object.entries(obj)) if (!codeCache.has(k)) codeCache.set(k, v)
}
export function dumpCodeCache() {
  return Object.fromEntries(codeCache)
}
export async function resolveCode(stock) {
  if (codeCache.has(stock.symbol)) return codeCache.get(stock.symbol)
  // 명시적 override 우선
  if (stock.naver) {
    const v = { code: stock.naver, domestic: false }
    codeCache.set(stock.symbol, v)
    return v
  }
  const kr = /^(\d{6})\.K[SQ]$/.exec(stock.symbol)
  if (kr) {
    const v = { code: kr[1], domestic: true }
    codeCache.set(stock.symbol, v)
    return v
  }
  const base = stock.symbol.split('.')[0]
  const suffix = (stock.symbol.split('.')[1] || '').toUpperCase()
  const norm = (s) => String(s || '').replace(/^0+/, '').toUpperCase()
  const baseN = norm(base)
  const nameN = (stock.name || '').toLowerCase()
  // 거래소 접미사 → 허용 국가 (숫자 코드 오매칭 방지: 예 1398.HK ↔ 1398.T 일본)
  const SUFFIX_NATION = {
    HK: ['CHN', 'HKG'], SS: ['CHN'], SZ: ['CHN'], T: ['JPN'], PA: ['FRA'],
    SW: ['CHE'], DE: ['DEU'], NS: ['IND'], AX: ['AUS'], SR: ['SAU'], L: ['GBR'], TO: ['CAN'],
  }
  const allowNation = SUFFIX_NATION[suffix]
  const natOk = (x) => !allowNation || allowNation.includes(x.nationCode)
  let resolved = null
  for (const q of [base, stock.name]) {
    if (!q) continue
    try {
      const j = await getJson(
        `https://m.stock.naver.com/front-api/search/autoComplete?query=${encodeURIComponent(q)}&target=stock`
      )
      const items = (j?.result?.items || []).filter((x) => x.category === 'stock' && x.reutersCode)
      // 정확 일치는 신뢰, 느슨한(숫자/이름) 일치는 국가 일치 필수
      const hit =
        items.find((x) => x.code === stock.symbol) ||
        items.find((x) => norm(x.code) === baseN && natOk(x)) ||
        items.find((x) => norm((x.reutersCode || '').split('.')[0]) === baseN && natOk(x)) ||
        items.find((x) => (x.name || '').toLowerCase() === nameN && natOk(x))
      if (hit) {
        resolved = { code: hit.reutersCode, domestic: false }
        break
      }
    } catch {
      /* 다음 후보 */
    }
  }
  codeCache.set(stock.symbol, resolved)
  return resolved
}

// 네이버 코인(업비트 기반) 시가총액 상위 — marketCap/tradePrice 는 KRW. 호출부에서 USD 환산.
// → [{ symbol, name, marketCapKrw, priceKrw, change24h }]
export async function fetchNaverCrypto(limit = 50) {
  const j = await getJson(
    `https://m.stock.naver.com/front-api/crypto/top?exchangeType=UPBIT&sortType=marketValue&pageSize=${limit}&page=1`
  )
  const list = j?.result?.contents || []
  return list
    .filter((c) => !c.isDelisting && Number.isFinite(c.marketCap) && c.marketCap > 0)
    .map((c) => ({
      symbol: (c.nfTicker || c.exchangeTicker || '').toUpperCase(),
      name: c.enName || c.krName,
      marketCapKrw: c.marketCap,
      priceKrw: Number.isFinite(c.tradePrice) ? c.tradePrice : null,
      change24h: Number.isFinite(c.changeRate) ? c.changeRate : null,
    }))
}

// 일봉 차트로 실제 기간 변동률(%) 계산.
// 거래일 오프셋: 24h≈1, 1m≈21, 3m≈63, 6m≈126, 1y≈252. 히스토리 부족 시 가장 오래된 종가로 클램프.
const OFFSETS = { c24h: 1, c1m: 21, c3m: 63, c6m: 126, c1y: 252 }
export async function fetchNaverChanges(stocks) {
  const out = {}
  await pool(stocks, 6, async (stock) => {
    const ref = await resolveCode(stock)
    if (!ref) return
    const url = ref.domestic
      ? `https://api.stock.naver.com/chart/domestic/item/${ref.code}?periodType=dayCandle&count=300`
      : `https://api.stock.naver.com/chart/foreign/item/${ref.code}?periodType=dayCandle&count=300`
    const j = await getJson(url)
    const infos = Array.isArray(j) ? j : j?.priceInfos || []
    const closes = infos.map((x) => Number(x.closePrice)).filter((v) => Number.isFinite(v) && v > 0)
    if (closes.length < 2) return
    const last = closes[closes.length - 1]
    const o = {}
    for (const [k, off] of Object.entries(OFFSETS)) {
      const idx = Math.max(0, closes.length - 1 - off)
      if (idx === closes.length - 1) continue // 비교 대상 없음
      const past = closes[idx]
      if (past > 0) o[k] = ((last - past) / past) * 100
    }
    out[stock.symbol] = o
  })
  return out
}

// 전체 주식 → { [symbol]: { marketCapKrw, priceUsd, priceKrw, change24h } }
export async function fetchNaverStocks(stocks) {
  const out = {}
  await pool(stocks, 6, async (stock) => {
    const ref = await resolveCode(stock)
    if (!ref) return

    if (ref.domestic) {
      const j = await getJson(`https://m.stock.naver.com/api/stock/${ref.code}/integration`)
      const infos = j.totalInfos || []
      const mv = infos.find((x) => x.code === 'marketValue')
      const marketCapKrw = mv ? parseKoreanMoney(String(mv.value)) : null
      if (!Number.isFinite(marketCapKrw)) return
      const deal = (j.dealTrendInfos && j.dealTrendInfos[0]) || {}
      const priceKrw = Number(String(deal.closePrice || '').replace(/,/g, '')) || null
      out[stock.symbol] = {
        marketCapKrw, priceUsd: null, priceKrw, change24h: null,
        naverCode: ref.code, naverDomestic: true,
      }
    } else {
      const j = await getJson(`https://api.stock.naver.com/stock/${ref.code}/basic`)
      const infos = j.stockItemTotalInfos || []
      const mv = infos.find((x) => x.code === 'marketValue')
      // valueDesc 는 원화 환산("6,833조...원"). 없으면 value(현지통화)라도 사용 시도.
      const marketCapKrw = mv ? parseKoreanMoney(String(mv.valueDesc || '')) : null
      if (!Number.isFinite(marketCapKrw)) return
      const isUsd = j.currencyType?.code === 'USD'
      const close = Number(j.closePrice)
      out[stock.symbol] = {
        marketCapKrw,
        priceUsd: isUsd && Number.isFinite(close) ? close : null,
        priceKrw: null,
        change24h: Number.isFinite(+j.fluctuationsRatio) ? +j.fluctuationsRatio : null,
        naverCode: ref.code, naverDomestic: false,
      }
    }
  })
  return out
}
