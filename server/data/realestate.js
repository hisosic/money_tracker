// 국가별 부동산 총액 추정치 (주거+상업, USD) — 큐레이션.
// ⚠️ 부동산은 실시간 시세 API가 없어 주기적 추정치만 존재합니다.
// 출처: Savills "Total Value of Global Real Estate", 한국은행 국민대차대조표,
//       미국 Fed Z.1(Households real estate), 각국 통계청/BIS (≈2024 기준).
// 거래되는 자산이 아니라 추정 총액이므로 price/변동률 없음.

export const realEstate = [
  { country: 'cn', name: '중국 부동산', value: 85_000_000_000_000 },
  { country: 'us', name: '미국 부동산', value: 52_000_000_000_000 },
  { country: 'de', name: '독일 부동산', value: 13_000_000_000_000 },
  { country: 'jp', name: '일본 부동산', value: 11_000_000_000_000 },
  { country: 'gb', name: '영국 부동산', value: 11_000_000_000_000 },
  { country: 'fr', name: '프랑스 부동산', value: 11_000_000_000_000 },
  { country: 'kr', name: '한국 부동산', value: 9_000_000_000_000 },
  { country: 'au', name: '호주 부동산', value: 9_000_000_000_000 },
  { country: 'in', name: '인도 부동산', value: 8_000_000_000_000 },
  { country: 'tw', name: '대만 부동산', value: 4_000_000_000_000 },
  { country: 'nl', name: '네덜란드 부동산', value: 3_000_000_000_000 },
  { country: 'ch', name: '스위스 부동산', value: 3_000_000_000_000 },
  { country: 'sa', name: '사우디 부동산', value: 2_000_000_000_000 },
  { country: 'dk', name: '덴마크 부동산', value: 2_000_000_000_000 },
]
