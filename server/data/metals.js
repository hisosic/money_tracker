// 귀금속 — 지상 추정 보유량(톤) × 가격(USD/oz) = 추정 시가총액
// naver(reuters) 가 있으면 네이버 실시간(USD/oz) 가격으로 시총 재계산 → stooq → fallback 순.
// aboveGroundTonnes: 전 세계 지상 추정 보유량(톤)
// 1 metric ton = 32,150.7 troy oz

export const OZ_PER_TONNE = 32_150.7

export const metals = [
  { symbol: 'GOLD',   name: '금 (Gold)',        country: 'world', naver: 'GCcv1', yahoo: 'GC=F', stooqSymbol: 'xauusd', aboveGroundTonnes: 216_265, fallbackPrice: 2_400 },
  { symbol: 'SILVER', name: '은 (Silver)',      country: 'world', naver: 'SIcv1', yahoo: 'SI=F', stooqSymbol: 'xagusd', aboveGroundTonnes: 1_800_000, fallbackPrice: 30 },
  { symbol: 'PLAT',   name: '백금 (Platinum)',  country: 'world', naver: 'PLcv1', yahoo: 'PL=F', stooqSymbol: 'xptusd', aboveGroundTonnes: 10_000, fallbackPrice: 1_000 },
  { symbol: 'PALL',   name: '팔라듐 (Palladium)', country: 'world', naver: 'PAcv1', yahoo: 'PA=F', stooqSymbol: 'xpdusd', aboveGroundTonnes: 8_000, fallbackPrice: 1_000 },
]
