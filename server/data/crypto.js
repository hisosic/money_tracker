// 가상화폐 폴백 데이터셋 (CoinGecko 실시간 호출 실패 시 사용)
// 네트워크가 가능한 환경에서는 CoinGecko가 이 값을 실시간 데이터로 대체합니다.
// 대략값 — 2025년 중반 기준.

export const cryptoFallback = [
  { id: 'bitcoin',     symbol: 'BTC',  name: 'Bitcoin',      price: 68_000,  marketCap: 1_340_000_000_000 },
  { id: 'ethereum',    symbol: 'ETH',  name: 'Ethereum',     price: 3_500,   marketCap: 420_000_000_000 },
  { id: 'tether',      symbol: 'USDT', name: 'Tether',       price: 1.0,     marketCap: 112_000_000_000 },
  { id: 'binancecoin', symbol: 'BNB',  name: 'BNB',          price: 580,     marketCap: 85_000_000_000 },
  { id: 'solana',      symbol: 'SOL',  name: 'Solana',       price: 150,     marketCap: 70_000_000_000 },
  { id: 'ripple',      symbol: 'XRP',  name: 'XRP',          price: 0.52,    marketCap: 29_000_000_000 },
  { id: 'usd-coin',    symbol: 'USDC', name: 'USD Coin',     price: 1.0,     marketCap: 33_000_000_000 },
  { id: 'dogecoin',    symbol: 'DOGE', name: 'Dogecoin',     price: 0.12,    marketCap: 18_000_000_000 },
  { id: 'cardano',     symbol: 'ADA',  name: 'Cardano',      price: 0.38,    marketCap: 13_500_000_000 },
  { id: 'tron',        symbol: 'TRX',  name: 'TRON',         price: 0.12,    marketCap: 10_500_000_000 },
  { id: 'avalanche-2', symbol: 'AVAX', name: 'Avalanche',    price: 27,      marketCap: 10_700_000_000 },
  { id: 'chainlink',   symbol: 'LINK', name: 'Chainlink',    price: 14,      marketCap: 8_700_000_000 },
  { id: 'polkadot',    symbol: 'DOT',  name: 'Polkadot',     price: 6,       marketCap: 8_600_000_000 },
  { id: 'matic-network', symbol: 'MATIC', name: 'Polygon',   price: 0.55,    marketCap: 5_400_000_000 },
  { id: 'litecoin',    symbol: 'LTC',  name: 'Litecoin',     price: 72,      marketCap: 5_400_000_000 },
  { id: 'shiba-inu',   symbol: 'SHIB', name: 'Shiba Inu',    price: 0.000017, marketCap: 10_000_000_000 },
  { id: 'wrapped-bitcoin', symbol: 'WBTC', name: 'Wrapped Bitcoin', price: 68_000, marketCap: 11_000_000_000 },
  { id: 'bitcoin-cash', symbol: 'BCH', name: 'Bitcoin Cash', price: 380,     marketCap: 7_500_000_000 },
  { id: 'uniswap',     symbol: 'UNI',  name: 'Uniswap',      price: 9.5,     marketCap: 5_700_000_000 },
  { id: 'stellar',     symbol: 'XLM',  name: 'Stellar',      price: 0.10,    marketCap: 3_000_000_000 },
].map((c) => ({
  id: `crypto:${c.id}`,
  symbol: c.symbol,
  name: c.name,
  category: 'crypto',
  country: 'crypto',
  sector: 'Cryptocurrency',
  price: c.price,
  marketCap: c.marketCap,
  change24h: null,
  image: null,
  live: false,
}))
