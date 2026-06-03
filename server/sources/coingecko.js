// CoinGecko — 가상화폐 시가총액 상위 종목을 실시간으로 가져옵니다.
// 무료 공개 API는 키 불필요. COINGECKO_API_KEY(데모 키)가 있으면 레이트리밋 완화에 사용.
// 30d≈1개월, 200d≈6개월, 1y≈1년
const ENDPOINT =
  'https://api.coingecko.com/api/v3/coins/markets' +
  '?vs_currency=usd&order=market_cap_desc&per_page=50&page=1' +
  '&sparkline=false&price_change_percentage=24h,30d,200d,1y'

export async function fetchCrypto() {
  const key = process.env.COINGECKO_API_KEY || ''
  const headers = { accept: 'application/json' }
  if (key) headers['x-cg-demo-api-key'] = key
  const res = await fetch(ENDPOINT, { headers, signal: AbortSignal.timeout(12_000) })
  if (!res.ok) throw new Error(`CoinGecko ${res.status}`)
  const data = await res.json()

  return data.map((c) => ({
    id: `crypto:${c.id}`,
    symbol: (c.symbol || '').toUpperCase(),
    name: c.name,
    category: 'crypto',
    country: 'crypto',
    sector: 'Cryptocurrency',
    price: c.current_price ?? null,
    marketCap: c.market_cap ?? 0,
    change24h: c.price_change_percentage_24h ?? null,
    change1m: Number.isFinite(c.price_change_percentage_30d_in_currency)
      ? c.price_change_percentage_30d_in_currency
      : null,
    change6m: Number.isFinite(c.price_change_percentage_200d_in_currency)
      ? c.price_change_percentage_200d_in_currency
      : null,
    change1y: Number.isFinite(c.price_change_percentage_1y_in_currency)
      ? c.price_change_percentage_1y_in_currency
      : null,
    image: c.image || null,
    live: true,
    source: 'coingecko',
  }))
}
