// Financial Modeling Prep — 환경변수 FMP_API_KEY 가 있을 때만 사용.
// 주식/ETF의 실시간 시가총액·가격·변동률(%)을 직접 제공 (무료 티어 약 250 req/day).
// 키가 없으면 fmpEnabled=false 가 되어 기존 Yahoo/Stooq 경로로 동작합니다.

// 키는 런타임에 읽음 (.env 로드 이후 평가되도록 지연)
export const fmpEnabled = () => !!process.env.FMP_API_KEY

export async function fetchFmpQuotes(symbols) {
  const KEY = process.env.FMP_API_KEY || ''
  if (!KEY) return {}
  const list = [...new Set(symbols.filter(Boolean))]
  if (list.length === 0) return {}
  const out = {}
  for (let i = 0; i < list.length; i += 40) {
    const chunk = list.slice(i, i + 40)
    const url =
      `https://financialmodelingprep.com/api/v3/quote/${encodeURIComponent(chunk.join(','))}` +
      `?apikey=${KEY}`
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(10_000) })
      if (!r.ok) continue
      const arr = await r.json()
      if (!Array.isArray(arr)) continue
      for (const q of arr) {
        out[q.symbol] = {
          price: Number.isFinite(q.price) ? q.price : null,
          marketCap: Number.isFinite(q.marketCap) ? q.marketCap : null,
          change24h: Number.isFinite(q.changesPercentage) ? q.changesPercentage : null,
        }
      }
    } catch {
      /* 청크 실패 무시 → 폴백 */
    }
  }
  return out
}
