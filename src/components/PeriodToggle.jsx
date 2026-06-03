import { PERIODS } from '../utils/format.js'

// 기간 세그먼트 토글 (24시간 / 1개월 / 3개월 / 6개월 / 1년)
export default function PeriodToggle({ value, onChange }) {
  return (
    <div className="inline-flex max-w-full overflow-x-auto rounded-lg bg-ink-800/80 ring-1 ring-white/10 p-0.5">
      {PERIODS.map((p) => {
        const active = value === p.key
        return (
          <button
            key={p.key}
            onClick={() => onChange(p.key)}
            className={`shrink-0 px-2.5 sm:px-3 py-1 rounded-md text-xs sm:text-sm font-medium transition-all whitespace-nowrap ${
              active ? 'bg-blue-500 text-white shadow' : 'text-slate-300 hover:text-white'
            }`}
          >
            {p.label}
          </button>
        )
      })}
    </div>
  )
}
