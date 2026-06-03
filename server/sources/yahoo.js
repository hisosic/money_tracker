// Yahoo Finance 비공식 엔드포인트 (API 키 불필요)
// 주식/ETF의 실시간 시가총액 + 가격 + 24h 변동률을 직접 가져옵니다.
// ⚠️ 비공식 API라 차단/스키마 변경 위험이 있어, 호출부에서 다단계 폴백을 둡니다.
//   - v7 quote: marketCap / regularMarketPrice / regularMarketChangePercent (crumb+cookie 필요)
//   - v8 chart: FX 환율(현지통화 → USD 변환용, crumb 불필요)

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/120.0 Safari/537.36'

// 통화 → USD 환산용 Yahoo FX 심볼.
// invert=false: regularMarketPrice 가 곧 'USD per 1 unit' (예: EURUSD=X ≈ 1.08)
// invert=true : regularMarketPrice 가 'unit per 1 USD' → 역수 (예: JPY=X ≈ 150 → 1/150)
const FX_MAP = {
  USD: null,
  EUR: { symbol: 'EURUSD=X', invert: false },
  GBP: { symbol: 'GBPUSD=X', invert: false },
  AUD: { symbol: 'AUDUSD=X', invert: false },
  JPY: { symbol: 'JPY=X', invert: true },
  KRW: { symbol: 'KRW=X', invert: true },
  HKD: { symbol: 'HKD=X', invert: true },
  CNY: { symbol: 'CNY=X', invert: true },
  INR: { symbol: 'INR=X', invert: true },
  SAR: { symbol: 'SAR=X', invert: true },
  CHF: { symbol: 'CHF=X', invert: true },
  DKK: { symbol: 'DKK=X', invert: true },
  TWD: { symbol: 'TWD=X', invert: true },
}

const CRUMB_TTL = 30 * 60 * 1000
let crumbCache = { crumb: null, cookie: null, ts: 0 }

function setCookieHeader(res) {
  const arr = res.headers.getSetCookie ? res.headers.getSetCookie() : []
  return arr.map((c) => c.split(';')[0]).join('; ')
}

async function getCrumb() {
  const now = Date.now()
  if (crumbCache.crumb && now - crumbCache.ts < CRUMB_TTL) return crumbCache

  // 1) 세션 쿠키 획득 (fc.yahoo.com → 실패 시 finance.yahoo.com)
  let cookie = ''
  for (const url of ['https://fc.yahoo.com/', 'https://finance.yahoo.com/']) {
    try {
      const r = await fetch(url, {
        headers: { 'user-agent': UA },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
      })
      cookie = setCookieHeader(r)
      if (cookie) break
    } catch {
      /* 다음 후보 시도 */
    }
  }
  if (!cookie) throw new Error('yahoo cookie 획득 실패')

  // 2) crumb 토큰 획득
  const cr = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
    headers: { 'user-agent': UA, cookie },
    signal: AbortSignal.timeout(8000),
  })
  const crumb = (await cr.text()).trim()
  if (!crumb || crumb.includes('<') || crumb.length > 64) {
    throw new Error('yahoo crumb 획득 실패')
  }

  crumbCache = { crumb, cookie, ts: now }
  return crumbCache
}

// 실시간 시세 배치 조회. 반환: { [yahooSymbol]: {price, marketCap, currency, change24h} }
export async function fetchYahooQuotes(symbols) {
  const list = [...new Set(symbols.filter(Boolean))]
  if (list.length === 0) return {}
  const { crumb, cookie } = await getCrumb()

  const out = {}
  for (let i = 0; i < list.length; i += 50) {
    const chunk = list.slice(i, i + 50)
    const url =
      'https://query1.finance.yahoo.com/v7/finance/quote' +
      `?symbols=${encodeURIComponent(chunk.join(','))}` +
      `&crumb=${encodeURIComponent(crumb)}`
    try {
      const r = await fetch(url, {
        headers: { 'user-agent': UA, cookie },
        signal: AbortSignal.timeout(10000),
      })
      if (!r.ok) continue
      const j = await r.json()
      for (const q of j?.quoteResponse?.result || []) {
        out[q.symbol] = {
          price: Number.isFinite(q.regularMarketPrice) ? q.regularMarketPrice : null,
          marketCap: Number.isFinite(q.marketCap) ? q.marketCap : null,
          currency: q.currency || 'USD',
          change24h: Number.isFinite(q.regularMarketChangePercent)
            ? q.regularMarketChangePercent
            : null,
        }
      }
    } catch {
      /* 청크 실패는 무시하고 폴백 */
    }
  }
  return out
}

// 심볼별 기간 변동률(%). v8 chart는 crumb 불필요.
// range: '1mo' | '6mo' | '1y' 등. interval은 range에 맞춰 자동.
// 변동률은 통화 무관(현지통화 기준 %라도 동일) → FX 변환 불필요.
export async function fetchYahooRangeChanges(symbols, range = '6mo') {
  const list = [...new Set(symbols.filter(Boolean))]
  const out = {}
  const interval = range === '1mo' ? '1d' : '1wk'
  const CONC = 8
  let idx = 0
  async function worker() {
    while (idx < list.length) {
      const sym = list[idx++]
      try {
        const url =
          `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}` +
          `?range=${range}&interval=${interval}`
        const r = await fetch(url, {
          headers: { 'user-agent': UA },
          signal: AbortSignal.timeout(9000),
        })
        if (!r.ok) continue
        const j = await r.json()
        const res = j?.chart?.result?.[0]
        const closes = (res?.indicators?.quote?.[0]?.close || []).filter(Number.isFinite)
        const first = closes[0]
        const last = res?.meta?.regularMarketPrice ?? closes[closes.length - 1]
        if (Number.isFinite(first) && first > 0 && Number.isFinite(last)) {
          out[sym] = ((last - first) / first) * 100
        }
      } catch {
        /* 개별 심볼 실패 무시 */
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONC, list.length) }, worker))
  return out
}

// 필요한 통화들의 'USD per 1 unit' 환율. 반환: { USD: 1, KRW: 0.00072, ... }
export async function fetchFxRates(currencies) {
  const need = [...new Set(currencies)].filter((c) => c && c !== 'USD')
  const rates = { USD: 1 }
  await Promise.all(
    need.map(async (c) => {
      const fx = FX_MAP[c]
      if (!fx) return
      try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(fx.symbol)}`
        const r = await fetch(url, {
          headers: { 'user-agent': UA },
          signal: AbortSignal.timeout(8000),
        })
        if (!r.ok) return
        const j = await r.json()
        const rate = j?.chart?.result?.[0]?.meta?.regularMarketPrice
        if (Number.isFinite(rate) && rate > 0) {
          rates[c] = fx.invert ? 1 / rate : rate
        }
      } catch {
        /* 해당 통화 환율 실패 → 호출부에서 큐레이션 폴백 */
      }
    })
  )
  return rates
}
