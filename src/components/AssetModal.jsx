import { useEffect } from 'react'
import {
  CATEGORY_META,
  CHANGE_FIELD,
  PERIODS,
  flagFor,
  formatPct,
  formatPrice,
  formatUSD,
} from '../utils/format.js'

const SOURCE_LABEL = {
  naver: '네이버 금융 실시간',
  coingecko: 'CoinGecko 실시간',
  fmp: 'FMP 실시간',
  yahoo: 'Yahoo 실시간',
  'yahoo-price': 'Yahoo 가격',
  stooq: 'Stooq',
  curated: '추정치',
  estimate: '추정치',
}

// 자산 상세 모달 — 기간별 변동률을 발산형 막대로 표시.
export default function AssetModal({ asset, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!asset) return null
  const meta = CATEGORY_META[asset.category]
  const flag = flagFor(asset)

  const changes = PERIODS.map((p) => ({
    key: p.key,
    label: p.label,
    v: asset[CHANGE_FIELD[p.key]],
  }))
  const maxAbs = Math.max(0.01, ...changes.map((c) => (Number.isFinite(c.v) ? Math.abs(c.v) : 0)))

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-ink-800 ring-1 ring-white/10 shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-3 min-w-0">
            {asset.image ? (
              <img src={asset.image} alt="" className="w-9 h-9 rounded-full" />
            ) : flag ? (
              <img src={flag} alt="" className="w-9 h-6 rounded object-cover ring-1 ring-white/10" />
            ) : (
              <span className="text-3xl leading-none">{meta?.emoji}</span>
            )}
            <div className="min-w-0">
              <div className="font-bold text-slate-100 truncate">{asset.name}</div>
              <div className="text-xs text-slate-500">
                {asset.symbol}
                <span
                  className="ml-2 px-1.5 py-0.5 rounded-full"
                  style={{ background: `${meta?.color}22`, color: meta?.color }}
                >
                  {meta?.emoji} {meta?.label}
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white text-xl leading-none px-2 -mt-1"
            aria-label="닫기"
          >
            ×
          </button>
        </div>

        {/* 핵심 수치 */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <Stat label="시가총액" value={formatUSD(asset.marketCap)} />
          <Stat label="가격" value={formatPrice(asset.price)} />
        </div>

        {/* 기간별 변동률 (발산형 막대) */}
        <div className="text-xs text-slate-400 mb-2">기간별 변동률</div>
        <div className="space-y-1.5">
          {changes.map((c) => (
            <DivergingBar key={c.key} label={c.label} v={c.v} maxAbs={maxAbs} />
          ))}
        </div>

        {asset.link && (
          <a
            href={asset.link}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex items-center justify-center gap-1.5 w-full rounded-lg bg-white/90 hover:bg-white text-ink-900 font-medium text-sm py-2 transition-colors"
          >
            {linkLabel(asset)}
            <span aria-hidden className="text-xs">↗</span>
          </a>
        )}

        <div className="mt-3 text-[11px] text-slate-500">
          데이터: {SOURCE_LABEL[asset.source] || (asset.live ? '실시간' : '추정치')}
          {asset.note ? ` · ${asset.note}` : ''}
        </div>
      </div>
    </div>
  )
}

// 링크 버튼 라벨 — 도착 사이트에 맞춰 표시
function linkLabel(asset) {
  if (asset.category === 'stock')
    return asset.link?.includes('naver') ? '네이버 금융에서 보기' : 'Google에서 보기'
  if (asset.category === 'crypto') return 'CoinGecko에서 보기'
  return '시세 보기'
}

function Stat({ label, value }) {
  return (
    <div className="rounded-lg bg-ink-700/60 ring-1 ring-white/5 px-3 py-2">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="text-base font-bold text-slate-100 tabular">{value}</div>
    </div>
  )
}

function DivergingBar({ label, v, maxAbs }) {
  const has = Number.isFinite(v)
  const up = has && v >= 0
  const w = has ? (Math.abs(v) / maxAbs) * 50 : 0
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-12 text-slate-400 shrink-0">{label}</span>
      <div className="relative flex-1 h-4 rounded bg-white/5">
        <div className="absolute inset-y-0 left-1/2 w-px bg-white/15" />
        {has && (
          <div
            className="absolute inset-y-0.5 rounded"
            style={{
              background: up ? '#22c55e' : '#fb7185',
              left: up ? '50%' : `${50 - w}%`,
              width: `${w}%`,
            }}
          />
        )}
      </div>
      <span
        className={`w-16 text-right shrink-0 tabular ${
          !has ? 'text-slate-600' : up ? 'text-emerald-400' : 'text-rose-400'
        }`}
      >
        {has ? formatPct(v) : '—'}
      </span>
    </div>
  )
}
