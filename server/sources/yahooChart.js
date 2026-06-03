// 야후 차트 엔드포인트(v8) — quote(v7)는 401이지만 chart는 열려 있음.
//   원자재 선물 가격 + 기간 변동률(일봉)을 가져온다. (단위는 심볼마다 다르나 비율 계산엔 무관)
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
const OFFSETS = { c1m: 21, c3m: 63, c6m: 126, c1y: 252 }

async function chart(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=1y&interval=1d`
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(12_000),
  })
  if (!res.ok) throw new Error(`yahoo chart ${res.status}`)
  return res.json()
}

// 10년 월봉 — { [yahooSymbol]: { 'YYYY-MM': close } }. 사이클 차트 장기 인덱스용.
export async function fetchYahooMonthly(symbols) {
  const out = {}
  await Promise.all(
    symbols.map(async (sym) => {
      try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
          sym
        )}?range=10y&interval=1mo`
        const res = await fetch(url, {
          headers: { 'User-Agent': UA, Accept: 'application/json' },
          signal: AbortSignal.timeout(15_000),
        })
        if (!res.ok) return
        const j = await res.json()
        const r = j?.chart?.result?.[0]
        if (!r) return
        const ts = r.timestamp || []
        const cl = r.indicators?.quote?.[0]?.close || []
        const m = {}
        for (let i = 0; i < ts.length; i++) {
          const close = cl[i]
          if (!Number.isFinite(close) || close <= 0) continue
          const d = new Date(ts[i] * 1000)
          m[`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`] = close
        }
        if (Object.keys(m).length) out[sym] = m
      } catch {
        /* skip */
      }
    })
  )
  return out
}

// commodities: [{ symbol, yahoo }]. 반환: { [symbol]: { priceUsd, change24h, changes:{c1m..c1y} } }
export async function fetchYahooCommodities(commodities) {
  const out = {}
  await Promise.all(
    commodities
      .filter((c) => c.yahoo)
      .map(async (c) => {
        try {
          const j = await chart(c.yahoo)
          const r = j?.chart?.result?.[0]
          if (!r) return
          const closes = (r.indicators?.quote?.[0]?.close || []).filter(
            (v) => Number.isFinite(v) && v > 0
          )
          if (closes.length < 30) return // 데이터 듬성한 비유동 심볼(우라늄 등) 제외
          // 가격·변동률 모두 종가 시리즈로 계산 (meta 가격이 시리즈와 어긋나는 심볼 회피)
          const price = closes[closes.length - 1]
          const prev = closes[closes.length - 2]
          const change24h = prev > 0 ? ((price - prev) / prev) * 100 : null
          const last = closes[closes.length - 1]
          const changes = {}
          for (const [k, off] of Object.entries(OFFSETS)) {
            const idx = closes.length - 1 - off
            if (idx >= 0) {
              const past = closes[idx]
              if (past > 0) changes[k] = ((last - past) / past) * 100
            }
          }
          if (Number.isFinite(price) && price > 0) {
            out[c.symbol] = { priceUsd: price, change24h, changes }
          }
        } catch {
          /* 추정치 유지 */
        }
      })
  )
  return out
}
