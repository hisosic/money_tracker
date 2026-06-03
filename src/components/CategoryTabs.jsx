import { CATEGORY_META } from '../utils/format.js'

const TABS = [
  { key: 'all', label: '전체', emoji: '🌍' },
  { key: 'stock', label: '주식', emoji: '📈' },
  { key: 'crypto', label: '가상화폐', emoji: '🪙' },
  { key: 'metal', label: '금속', emoji: '🥇' },
  { key: 'commodity', label: '원자재', emoji: '🛢️' },
  { key: 'realestate', label: '부동산', emoji: '🏠' },
]

export default function CategoryTabs({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {TABS.map((t) => {
        const active = value === t.key
        const color = CATEGORY_META[t.key]?.color
        return (
          <button
            key={t.key}
            onClick={() => onChange(t.key)}
            className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition-all ring-1 ${
              active
                ? 'ring-transparent text-ink-900'
                : 'ring-white/10 text-slate-300 hover:ring-white/25'
            }`}
            style={active ? { background: color || '#e6ebf5' } : {}}
          >
            {t.emoji} {t.label}
          </button>
        )
      })}
    </div>
  )
}
