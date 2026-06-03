// 증권(주식/ETF) 시세 해석 — 순수 함수(테스트 가능).
// 우선순위: ① 네이버(한국 주식 KRW→USD) → ② FMP 시총(USD) → ③ Yahoo 시총(USD환산)
//          → ④ Yahoo 가격×주식수 → ⑤ Stooq 가격×주식수 → ⑥ 큐레이션

export function pctChange(curr, prev) {
  if (!Number.isFinite(curr) || !Number.isFinite(prev) || prev === 0) return null
  return ((curr - prev) / prev) * 100
}

// 미국 상장(또는 USD 표기 ADR) 여부 — 해외 거래소 접미사가 없으면 USD로 간주
const FOREIGN_SUFFIX = /\.(KS|KQ|HK|SS|SR|PA|SW|DE|T|NS|AX|L|TO)$/i
export function isUsdListed(symbol) {
  return !FOREIGN_SUFFIX.test(symbol || '')
}

// src = { naver, fmp, quotes, fx, stooq }
//   naver: { [심볼]: {marketCapKrw, priceUsd, priceKrw, change24h} }  (한국·미국·해외 통합)
//   fmp:   { [심볼]: {price, marketCap, change24h} }  (USD)
//   quotes:{ [야후심볼]: {price, marketCap, currency, change24h} }
//   fx:    { USD:1, KRW: USD per 1 KRW, ... }
//   stooq: { 'aapl.us': 210.5, ... }
export function resolveSecurity(item, category, src, snapshot = {}) {
  const { naver = {}, fmp = {}, quotes = {}, fx = { USD: 1 }, stooq = {} } = src || {}
  const id = `${category}:${item.symbol}`
  const shares = item.shares
  const ysym = item.yahoo || item.symbol

  // ① 네이버 — 모든 주식(한국·미국·해외) KRW 시총 → USD 환산
  const nv = naver[item.symbol]
  if (nv && Number.isFinite(nv.marketCapKrw) && Number.isFinite(fx.KRW)) {
    const priceUsd = Number.isFinite(nv.priceUsd)
      ? nv.priceUsd
      : Number.isFinite(nv.priceKrw)
        ? nv.priceKrw * fx.KRW
        : null
    return {
      id,
      price: priceUsd,
      marketCap: nv.marketCapKrw * fx.KRW,
      change24h: nv.change24h ?? null,
      live: true,
      source: 'naver',
    }
  }

  // ② FMP 시총 (USD 상장 종목만 — 해외 통화 혼선 방지)
  const fsym = item.fmp || ysym
  const fq = fmp[fsym]
  if (fq && Number.isFinite(fq.marketCap) && isUsdListed(item.symbol)) {
    return {
      id,
      price: Number.isFinite(fq.price) ? fq.price : null,
      marketCap: fq.marketCap,
      change24h: fq.change24h ?? null,
      live: true,
      source: 'fmp',
    }
  }

  // ③ Yahoo 시총 (현지통화 → USD)
  const q = quotes[ysym]
  const rate = q ? (q.currency === 'USD' ? 1 : fx[q.currency]) : undefined
  if (q && Number.isFinite(q.marketCap) && Number.isFinite(rate)) {
    return {
      id,
      price: Number.isFinite(q.price) ? q.price * rate : null,
      marketCap: q.marketCap * rate,
      change24h: q.change24h ?? null,
      live: true,
      source: 'yahoo',
    }
  }
  // ④ Yahoo 실시간 가격 × 큐레이션 주식수 (ETF/시총 누락 종목)
  if (q && Number.isFinite(q.price) && Number.isFinite(rate) && shares) {
    const priceUsd = q.price * rate
    return {
      id,
      price: priceUsd,
      marketCap: priceUsd * shares,
      change24h: q.change24h ?? null,
      live: true,
      source: 'yahoo-price',
    }
  }
  // ⑤ Stooq 실시간 가격 × 큐레이션 주식수 (US 종목 가정 → USD)
  const sp = item.stooqSymbol ? stooq[item.stooqSymbol.toLowerCase()] : undefined
  if (Number.isFinite(sp) && shares) {
    return {
      id,
      price: sp,
      marketCap: sp * shares,
      change24h: pctChange(sp, snapshot[id]),
      live: true,
      source: 'stooq',
    }
  }
  // ⑥ 큐레이션 정적값
  return {
    id,
    price: null,
    marketCap: item.baseMarketCap,
    change24h: null,
    live: false,
    source: 'curated',
  }
}
