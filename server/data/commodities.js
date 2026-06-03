// 원자재 — "시가총액" 개념이 모호하므로 연간 글로벌 생산 가치(추정)를 사용합니다.
// estValue = 연간 생산량 × 가격 (대략값). 프론트엔드에 "연간 생산 가치(추정)"로 표시됩니다.
//
// naver(reuters) 또는 yahoo(차트심볼) + basePrice 가 있으면 실시간 가격으로 생산가치를 비례 반영:
//   liveValue = estValue × (livePrice / basePrice).  basePrice = 현재가 근처 기준값(같은 단위).
// 우선순위: 네이버(원유·가스·구리) → 야후(곡물·소프트·산업금속) → 추정.
// 니켈(야후 깔끔한 선물 없음)·리튬(ETF뿐, 가격 프록시 부정확)은 추정치 유지.

export const commodities = [
  { symbol: 'WTI',    name: '원유 (Crude Oil, WTI)', country: 'world', estValue: 2_700_000_000_000, unit: 'bbl', naver: 'CLcv1', yahoo: 'CL=F', basePrice: 75,  note: '연간 생산 가치 추정 (실시간 유가 반영)' },
  { symbol: 'NATGAS', name: '천연가스 (Natural Gas)', country: 'world', estValue: 900_000_000_000, unit: 'MMBtu', naver: 'NGcv1', yahoo: 'NG=F', basePrice: 3.5, note: '연간 생산 가치 추정 (실시간 가스가 반영)' },
  { symbol: 'COPPER', name: '구리 (Copper)',         country: 'world', estValue: 250_000_000_000, unit: 't', naver: 'HGcv1', yahoo: 'HG=F', basePrice: 5.0, note: '연간 생산 가치 추정 (실시간 구리가 반영)' },
  { symbol: 'WHEAT',  name: '밀 (Wheat)',           country: 'world', estValue: 180_000_000_000, unit: 't', yahoo: 'ZW=F', basePrice: 600,  note: '연간 생산 가치 추정 (야후 실시간 반영)' },
  { symbol: 'COFFEE', name: '커피 (Coffee)',         country: 'world', estValue: 100_000_000_000, unit: 't', yahoo: 'KC=F', basePrice: 259,  note: '연간 생산 가치 추정 (야후 실시간 반영)' },
  // ── 확장: 산업금속 · 곡물 ──────────────────────────
  { symbol: 'IRON',   name: '철광석 (Iron Ore)',     country: 'world', estValue: 280_000_000_000, unit: 't', note: '연간 생산 가치 추정' },
  { symbol: 'ALU',    name: '알루미늄 (Aluminum)',   country: 'world', estValue: 160_000_000_000, unit: 't', yahoo: 'ALI=F', basePrice: 3778, note: '연간 생산 가치 추정 (야후 실시간 반영)' },
  { symbol: 'NICKEL', name: '니켈 (Nickel)',         country: 'world', estValue: 55_000_000_000,  unit: 't', note: '연간 생산 가치 추정' },
  { symbol: 'URANIUM',name: '우라늄 (Uranium)',      country: 'world', estValue: 12_000_000_000,  unit: 'lb', note: '연간 생산 가치 추정' },
  { symbol: 'LITHIUM',name: '리튬 (Lithium)',        country: 'world', estValue: 40_000_000_000,  unit: 't', note: '연간 생산 가치 추정' },
  { symbol: 'CORN',   name: '옥수수 (Corn)',         country: 'world', estValue: 250_000_000_000, unit: 't', yahoo: 'ZC=F', basePrice: 440,  note: '연간 생산 가치 추정 (야후 실시간 반영)' },
  { symbol: 'SOYBEAN',name: '대두 (Soybeans)',       country: 'world', estValue: 150_000_000_000, unit: 't', yahoo: 'ZS=F', basePrice: 1167, note: '연간 생산 가치 추정 (야후 실시간 반영)' },
  { symbol: 'SUGAR',  name: '설탕 (Sugar)',          country: 'world', estValue: 90_000_000_000,  unit: 't', yahoo: 'SB=F', basePrice: 14.4, note: '연간 생산 가치 추정 (야후 실시간 반영)' },
  { symbol: 'COTTON', name: '면화 (Cotton)',         country: 'world', estValue: 40_000_000_000,  unit: 't', yahoo: 'CT=F', basePrice: 78,   note: '연간 생산 가치 추정 (야후 실시간 반영)' },
]
