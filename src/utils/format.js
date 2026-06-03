// 표시 통화 (모듈 전역) — App에서 setDisplayCurrency로 설정하면 모든 포맷이 반영됨.
// 내부 값은 항상 USD 기준. KRW일 때 실시간 환율(krwPerUsd)로 환산.
let _ccy = { code: 'USD', krwPerUsd: 1380 }
export function setDisplayCurrency(code, krwPerUsd) {
  _ccy = {
    code: code === 'KRW' ? 'KRW' : 'USD',
    krwPerUsd: Number.isFinite(krwPerUsd) && krwPerUsd > 0 ? krwPerUsd : _ccy.krwPerUsd,
  }
}
export function currentCurrency() {
  return _ccy.code
}

function formatKRW(won) {
  const a = Math.abs(won)
  const s = won < 0 ? '-' : ''
  if (a >= 1e12) return `${s}₩${(a / 1e12).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}조`
  if (a >= 1e8) return `${s}₩${Math.round(a / 1e8).toLocaleString('ko-KR')}억`
  if (a >= 1e4) return `${s}₩${Math.round(a / 1e4).toLocaleString('ko-KR')}만`
  return `${s}₩${Math.round(a).toLocaleString('ko-KR')}`
}

// n: USD 금액(시가총액 등)
export function formatUSD(n) {
  if (n == null || !Number.isFinite(n)) return '—'
  if (_ccy.code === 'KRW') return formatKRW(n * _ccy.krwPerUsd)
  const abs = Math.abs(n)
  if (abs >= 1e12) return `$${(n / 1e12).toFixed(2)}T`
  if (abs >= 1e9) return `$${(n / 1e9).toFixed(2)}B`
  if (abs >= 1e6) return `$${(n / 1e6).toFixed(2)}M`
  if (abs >= 1e3) return `$${(n / 1e3).toFixed(2)}K`
  return `$${n.toFixed(2)}`
}

// n: USD 가격
export function formatPrice(n) {
  if (n == null || !Number.isFinite(n)) return '—'
  if (_ccy.code === 'KRW') {
    const w = n * _ccy.krwPerUsd
    return w >= 1e8 ? `₩${(w / 1e8).toFixed(2)}억` : `₩${Math.round(w).toLocaleString('ko-KR')}`
  }
  if (n >= 1000) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
  if (n >= 1) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
  return `$${n.toLocaleString('en-US', { maximumFractionDigits: 6 })}`
}

export function formatPct(n) {
  if (n == null || !Number.isFinite(n)) return '—'
  const sign = n > 0 ? '+' : ''
  return `${sign}${n.toFixed(2)}%`
}

export const CATEGORY_META = {
  stock: { label: '주식', color: '#3b82f6', emoji: '📈' },
  crypto: { label: '가상화폐', color: '#f59e0b', emoji: '🪙' },
  metal: { label: '금속', color: '#eab308', emoji: '🥇' },
  commodity: { label: '원자재', color: '#10b981', emoji: '🛢️' },
  realestate: { label: '부동산', color: '#a16207', emoji: '🏠' },
}

export function categoryColor(cat) {
  return CATEGORY_META[cat]?.color || '#64748b'
}

// 기간 토글
export const PERIODS = [
  { key: '24h', label: '24시간' },
  { key: '1m', label: '1개월' },
  { key: '3m', label: '3개월' },
  { key: '6m', label: '6개월' },
  { key: '1y', label: '1년' },
]
export const PERIOD_LABEL = {
  '24h': '24시간',
  '1m': '1개월',
  '3m': '3개월',
  '6m': '6개월',
  '1y': '1년',
}
// 기간 키 → 자산 변동률 필드명
export const CHANGE_FIELD = {
  '24h': 'change24h',
  '1m': 'change1m',
  '3m': 'change3m',
  '6m': 'change6m',
  '1y': 'change1y',
}

// 국가 플래그 이미지 (flagcdn). 가상화폐/금속/원자재는 이모지로 대체.
export function flagFor(asset) {
  if (asset.country === 'crypto') return null
  if (asset.country === 'world') return null
  return `https://flagcdn.com/w40/${asset.country}.png`
}

// 국가 코드 → 한글 이름 + 이모지(특수 그룹용)
export const COUNTRY_NAMES = {
  us: '미국',
  cn: '중국',
  jp: '일본',
  kr: '한국',
  tw: '대만',
  in: '인도',
  sa: '사우디',
  gb: '영국',
  fr: '프랑스',
  de: '독일',
  eu: '유로존',
  nl: '네덜란드',
  ch: '스위스',
  dk: '덴마크',
  au: '호주',
  crypto: '가상화폐 (글로벌)',
  world: '글로벌 / 원자재',
}

export function countryLabel(code) {
  return COUNTRY_NAMES[code] || (code ? code.toUpperCase() : '기타')
}

// 국가 대략 위·경도 (지도 투영용) [lat, lon]
export const COUNTRY_COORDS = {
  us: [38, -97],
  cn: [35, 105],
  jp: [36, 138],
  kr: [36, 128],
  tw: [23.7, 121],
  in: [22, 79],
  sa: [24, 45],
  // 유럽은 지리적으로 밀집 → 가독성 위해 약간 부채꼴로 벌림(양식화)
  gb: [57, -12],
  nl: [58, 0],
  dk: [62, 11],
  de: [49, 17],
  fr: [43, -3],
  ch: [44, 9],
  au: [-25, 133],
}

// 히트맵 그룹 타일용 플래그 (국가 코드일 때만)
export function flagForCountry(code) {
  if (!code || code === 'crypto' || code === 'world') return null
  return `https://flagcdn.com/w40/${code}.png`
}

export function sectorLabel(sector) {
  const map = {
    Technology: '기술',
    Financials: '금융',
    Healthcare: '헬스케어',
    Energy: '에너지',
    Consumer: '소비재',
    Communication: '커뮤니케이션',
    Materials: '소재',
    Industrials: '산업재',
    Utilities: '유틸리티',
    Cryptocurrency: '가상화폐',
    'Precious Metal': '귀금속',
    Commodity: '원자재',
  }
  return map[sector] || sector || '기타'
}
