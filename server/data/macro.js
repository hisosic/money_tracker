// 글로벌 매크로 자산군 (자산 '클래스' 단위 추정 규모, USD)
// 개별 종목과 스케일이 10~100배 달라 메인 트리맵/도넛/테이블에는 넣지 않고,
// 별도 "글로벌 자산 규모 비교" 패널에서만 사용합니다.
// 출처: 공개 추정치 (2024~2025). 정확도 보장 안 함 — 참고용.

export const macro = [
  { key: 'realestate', label: '부동산 (Real Estate)',      value: 330_000_000_000_000, color: '#f97316', note: '전 세계 부동산 총가치 추정' },
  { key: 'debt',       label: '채권·부채 (Global Debt)',    value: 140_000_000_000_000, color: '#ef4444', note: '글로벌 채권 시장 규모 추정' },
  { key: 'equities',   label: '주식 (Global Equities)',     value: 115_000_000_000_000, color: '#3b82f6', note: '전 세계 상장주식 시총 합계' },
  { key: 'money',      label: '통화량 (Money Supply, M2)',  value: 110_000_000_000_000, color: '#22c55e', note: '주요국 M2 통화량 합계 추정' },
  { key: 'gold',       label: '금 (Gold)',                  value: 17_000_000_000_000,  color: '#eab308', note: '지상 금 총가치 추정' },
  { key: 'crypto',     label: '가상화폐 (Crypto)',          value: 2_500_000_000_000,   color: '#f59e0b', note: '전 세계 가상화폐 시총 합계' },
]
