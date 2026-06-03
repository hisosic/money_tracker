// Stooq 무료 CSV 가격 — API 키 불필요
// 여러 심볼의 종가를 한 번에 가져옵니다.
// 예: https://stooq.com/q/l/?s=aapl.us,msft.us&f=sd2t2ohlcvn&h&e=csv

function parseCsv(text) {
  const lines = text.trim().split('\n')
  if (lines.length < 2) return {}
  const header = lines[0].split(',')
  const symIdx = header.indexOf('Symbol')
  const closeIdx = header.indexOf('Close')
  const out = {}
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',')
    const sym = (cols[symIdx] || '').toLowerCase()
    const close = parseFloat(cols[closeIdx])
    if (sym && Number.isFinite(close)) out[sym] = close
  }
  return out
}

export async function fetchStooqPrices(symbols) {
  const unique = [...new Set(symbols.filter(Boolean).map((s) => s.toLowerCase()))]
  if (unique.length === 0) return {}

  // Stooq는 한 요청에 여러 심볼을 허용하지만, 안정성을 위해 청크로 나눕니다.
  const chunks = []
  for (let i = 0; i < unique.length; i += 20) chunks.push(unique.slice(i, i + 20))

  const result = {}
  for (const chunk of chunks) {
    const url = `https://stooq.com/q/l/?s=${chunk.join(',')}&f=sd2t2ohlcvn&h&e=csv`
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000) })
      if (!res.ok) continue
      const text = await res.text()
      Object.assign(result, parseCsv(text))
    } catch {
      // 개별 청크 실패는 무시하고 폴백값 사용
    }
  }
  return result
}
