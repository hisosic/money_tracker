import { useState, useMemo } from 'react'
import {
  formatUSD,
  formatPrice,
  formatPct,
  CATEGORY_META,
  CHANGE_FIELD,
  PERIOD_LABEL,
  flagFor,
} from '../utils/format.js'

function RankCell({ rank, delta, period }) {
  const has = Number.isFinite(delta) && delta !== 0
  const up = delta > 0
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className="text-slate-400">{rank}</span>
      {Number.isFinite(delta) ? (
        delta === 0 ? (
          <span className="text-[10px] text-slate-600">–</span>
        ) : (
          <span
            className={`text-[10px] ${up ? 'text-emerald-400' : 'text-rose-400'}`}
            title={`${period} 글로벌 시총 순위 ${up ? '상승' : '하락'} ${Math.abs(delta)}단계`}
          >
            {up ? '▲' : '▼'}
            {Math.abs(delta)}
          </span>
        )
      ) : null}
    </div>
  )
}

function ChangeCell({ value }) {
  if (value == null) return <span className="text-slate-500">—</span>
  const up = value >= 0
  return (
    <span className={up ? 'text-emerald-400' : 'text-rose-400'}>
      {up ? '▲' : '▼'} {formatPct(Math.abs(value)).replace('+', '')}
    </span>
  )
}

function AssetIcon({ asset }) {
  const flag = flagFor(asset)
  if (asset.image) {
    return <img src={asset.image} alt="" className="w-6 h-6 rounded-full" />
  }
  if (flag) {
    return (
      <img
        src={flag}
        alt={asset.country}
        className="w-6 h-4 rounded-sm object-cover ring-1 ring-white/10"
      />
    )
  }
  return <span className="text-lg leading-none">{CATEGORY_META[asset.category]?.emoji}</span>
}

export default function AssetTable({ assets, period = '24h', onSelect, rankField = 'globalRank' }) {
  const changeField = CHANGE_FIELD[period] || 'change24h'
  const COLUMNS = [
    { key: 'rank', label: '#', sortable: false, align: 'right' },
    { key: 'name', label: '자산', sortable: true, align: 'left' },
    { key: 'category', label: '분류', sortable: true, align: 'left' },
    { key: 'price', label: '가격', sortable: true, align: 'right' },
    { key: changeField, label: PERIOD_LABEL[period], sortable: true, align: 'right' },
    { key: 'marketCap', label: '시가총액', sortable: true, align: 'right' },
  ]
  const [sortKey, setSortKey] = useState('marketCap')
  const [dir, setDir] = useState('desc')

  const sorted = useMemo(() => {
    const arr = [...assets]
    arr.sort((a, b) => {
      let av = a[sortKey]
      let bv = b[sortKey]
      if (typeof av === 'string') {
        return dir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
      }
      av = av ?? -Infinity
      bv = bv ?? -Infinity
      return dir === 'asc' ? av - bv : bv - av
    })
    return arr
  }, [assets, sortKey, dir])

  function toggleSort(key) {
    if (key === sortKey) {
      setDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setDir('desc')
    }
  }

  return (
    <div className="overflow-x-auto rounded-xl ring-1 ring-white/5 bg-ink-800/60">
      <table className="w-full text-sm tabular">
        <thead>
          <tr className="text-slate-400 border-b border-white/5">
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                onClick={() => c.sortable && toggleSort(c.key)}
                className={`px-3 py-3 font-medium whitespace-nowrap ${
                  c.align === 'right' ? 'text-right' : 'text-left'
                } ${c.sortable ? 'cursor-pointer hover:text-white select-none' : ''}`}
              >
                {c.label}
                {sortKey === c.key && (
                  <span className="ml-1 text-blue-400">{dir === 'asc' ? '▲' : '▼'}</span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((a, i) => (
            <tr
              key={a.id}
              onClick={() => onSelect?.(a)}
              className="border-b border-white/5 hover:bg-white/5 transition-colors cursor-pointer"
            >
              <td className="px-3 py-2.5 text-right">
                <RankCell rank={a[rankField] ?? a.globalRank ?? i + 1} delta={a.rankChange?.[period]} period={PERIOD_LABEL[period]} />
              </td>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <AssetIcon asset={a} />
                  <div className="min-w-0">
                    <div className="font-medium text-slate-100 truncate max-w-[180px]">
                      {a.name}
                    </div>
                    <div className="text-xs text-slate-500">{a.symbol}</div>
                  </div>
                </div>
              </td>
              <td className="px-3 py-2.5">
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs"
                  style={{
                    background: `${CATEGORY_META[a.category]?.color}22`,
                    color: CATEGORY_META[a.category]?.color,
                  }}
                >
                  {CATEGORY_META[a.category]?.emoji} {CATEGORY_META[a.category]?.label}
                </span>
              </td>
              <td className="px-3 py-2.5 text-right text-slate-300">
                {formatPrice(a.price)}
              </td>
              <td className="px-3 py-2.5 text-right">
                <ChangeCell value={a[changeField]} />
              </td>
              <td className="px-3 py-2.5 text-right font-semibold text-slate-100">
                {formatUSD(a.marketCap)}
              </td>
            </tr>
          ))}
          {sorted.length === 0 && (
            <tr>
              <td colSpan={6} className="px-3 py-10 text-center text-slate-500">
                결과가 없습니다.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
