import { useEffect, useState, useCallback, useMemo } from 'react'
import { getAssets, getSummary } from './api.js'
import { formatUSD, CATEGORY_META, countryLabel, sectorLabel, setDisplayCurrency } from './utils/format.js'
import CategoryTabs from './components/CategoryTabs.jsx'
import Treemap from './components/Treemap.jsx'
import Heatmap from './components/Heatmap.jsx'
import FlowMap from './components/FlowMap.jsx'
import CountryFlowChart from './components/CountryFlowChart.jsx'
import CycleChart from './components/CycleChart.jsx'
import PeriodToggle from './components/PeriodToggle.jsx'
import TopMovers from './components/TopMovers.jsx'
import AssetModal from './components/AssetModal.jsx'
import MacroPanel from './components/MacroPanel.jsx'
import RatesPanel from './components/RatesPanel.jsx'
import DonutChart from './components/DonutChart.jsx'
import AssetTable from './components/AssetTable.jsx'

const REFRESH_MS = 60_000

// localStorage 헬퍼 (UI 상태 유지)
const ls = {
  get: (k, d) => {
    try {
      return localStorage.getItem(k) ?? d
    } catch {
      return d
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v)
    } catch {
      /* noop */
    }
  },
}

function relTime(iso, now) {
  if (!iso) return '—'
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000)
  if (s < 60) return '방금 전'
  if (s < 3600) return `${Math.floor(s / 60)}분 전`
  return `${Math.floor(s / 3600)}시간 전`
}

export default function App() {
  const [category, setCategory] = useState(() => {
    const c = ls.get('gmt.category', 'all')
    return c === 'etf' ? 'all' : c // ETF 제거됨 — 과거 저장값 보정
  })
  const [flowPeriod, setFlowPeriod] = useState(() => ls.get('gmt.period', '6m'))
  const [query, setQuery] = useState(() => ls.get('gmt.query', ''))
  const [assets, setAssets] = useState([])
  const [summary, setSummary] = useState(null)
  const [meta, setMeta] = useState({ updatedAt: null, sources: {} })
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(null)
  const [now, setNow] = useState(Date.now())
  const [drill, setDrill] = useState(null) // { kind:'country'|'sector', value, label }
  const [selectedAsset, setSelectedAsset] = useState(null)
  const [tab, setTab] = useState(() => ls.get('gmt.tab', 'overview'))
  const [excludeRE, setExcludeRE] = useState(() => ls.get('gmt.excludeRE', '0') === '1')
  const [currency, setCurrency] = useState(() => ls.get('gmt.ccy', 'USD'))

  useEffect(() => ls.set('gmt.category', category), [category])
  useEffect(() => ls.set('gmt.period', flowPeriod), [flowPeriod])
  useEffect(() => ls.set('gmt.query', query), [query])
  useEffect(() => ls.set('gmt.tab', tab), [tab])
  useEffect(() => ls.set('gmt.excludeRE', excludeRE ? '1' : '0'), [excludeRE])
  useEffect(() => ls.set('gmt.ccy', currency), [currency])

  // 표시 통화 설정 (모든 포맷 함수가 모듈 전역으로 참조) — 렌더 전 동기 적용
  setDisplayCurrency(currency, summary?.usdKrw)

  const load = useCallback(async () => {
    try {
      setError(null)
      const [a, s] = await Promise.all([
        getAssets({ category, q: query }),
        getSummary(),
      ])
      setAssets(a.assets)
      setMeta({ updatedAt: a.updatedAt, sources: a.sources })
      setSummary(s)
      setNow(Date.now())
    } catch (e) {
      setError(e.message || '데이터를 불러오지 못했습니다.')
    } finally {
      setLoading(false)
    }
  }, [category, query])

  const manualRefresh = useCallback(async () => {
    setRefreshing(true)
    await load()
    setRefreshing(false)
  }, [load])

  const goRanking = useCallback(() => {
    setTab('ranking')
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 30)
  }, [])

  // 트리맵 클릭 → 자산군 필터 + 랭킹 탭
  const handleTreemapPick = useCallback(
    (cat) => {
      setCategory(cat)
      setDrill(null)
      goRanking()
    },
    [goRanking]
  )
  // 히트맵 클릭 → 국가/섹터 필터 + 랭킹 탭
  const handleHeatmapPick = useCallback(
    (dim, code, label) => {
      setDrill({ kind: dim, value: code, label })
      goRanking()
    },
    [goRanking]
  )

  // 테이블에 적용할 드릴 필터 (서버 카테고리 필터 위에 클라이언트 필터)
  const tableAssets = useMemo(() => {
    let list = assets
    if (drill) {
      const f = drill.kind === 'country' ? 'country' : 'sector'
      list = list.filter((a) => a[f] === drill.value)
    }
    if (excludeRE) list = list.filter((a) => a.category !== 'realestate')
    return list
  }, [assets, drill, excludeRE])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    const id = setInterval(load, REFRESH_MS)
    return () => clearInterval(id)
  }, [load])

  // 상대 시간 갱신용 틱
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 20_000)
    return () => clearInterval(id)
  }, [])

  const updatedAbs = meta.updatedAt
    ? new Date(meta.updatedAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })
    : '—'

  return (
    <div className="min-h-screen">
      {/* 헤더 */}
      <header className="border-b border-white/5 bg-ink-900/70 backdrop-blur sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              🌍 Global Money Tracker
            </h1>
            <p className="text-sm text-slate-400">
              전 세계 주식 · 가상화폐 · 금속 · 원자재 시가총액을 한눈에
            </p>
          </div>
          <div className="text-right text-xs text-slate-400">
            <div className="flex items-center gap-2 justify-end">
              {/* 통화 토글 */}
              <div className="inline-flex rounded-md ring-1 ring-white/10 overflow-hidden">
                {['USD', 'KRW'].map((c) => (
                  <button
                    key={c}
                    onClick={() => setCurrency(c)}
                    className={`px-2 py-1 font-medium transition-colors ${
                      currency === c ? 'bg-blue-500 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {c === 'USD' ? '$' : '₩'}
                  </button>
                ))}
              </div>
              <span>
                갱신 <span className="text-slate-200">{relTime(meta.updatedAt, now)}</span>
                <span className="text-slate-500"> ({updatedAbs})</span>
              </span>
              <button
                onClick={manualRefresh}
                disabled={refreshing}
                title="새로고침"
                className="rounded-md px-1.5 py-1 ring-1 ring-white/10 hover:ring-white/30 hover:text-white transition-colors disabled:opacity-50"
              >
                <span className={`inline-block ${refreshing ? 'animate-spin' : ''}`}>↻</span>
              </button>
            </div>
            <div className="flex gap-2 justify-end mt-1 flex-wrap">
              <SourceBadge label="주식·해외(네이버)" status={meta.sources?.naver} />
              <SourceBadge label="코인" status={meta.sources?.crypto} />
              <SourceBadge label="금속" status={meta.sources?.metal ?? meta.sources?.stooq} />
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {error && (
          <div className="rounded-lg bg-rose-500/10 ring-1 ring-rose-500/30 px-4 py-3 text-rose-300 text-sm">
            ⚠️ {error} — 서버가 실행 중인지 확인하세요 (npm run dev).
          </div>
        )}

        <TabNav tab={tab} onChange={setTab} />

        {tab === 'overview' && (
        <div className="space-y-6">
        {/* 요약 카드 */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {summary &&
            Object.entries(CATEGORY_META).map(([key, m]) => (
              <div
                key={key}
                className="rounded-xl bg-ink-800/60 ring-1 ring-white/5 px-4 py-3"
              >
                <div className="flex items-center gap-2 text-sm text-slate-400">
                  <span>{m.emoji}</span>
                  {m.label}
                </div>
                <div className="text-xl font-bold mt-1" style={{ color: m.color }}>
                  {formatUSD(summary.byCategory?.[key] || 0)}
                </div>
              </div>
            ))}
        </section>

        {/* 트리맵 + 도넛 */}
        <section className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-xl bg-ink-800/40 ring-1 ring-white/5 p-4">
            <h2 className="text-sm font-semibold text-slate-300 mb-3">
              시가총액 비중 트리맵 {category !== 'all' && `· ${CATEGORY_META[category]?.label}`}
            </h2>
            {loading ? (
              <Skeleton h={460} />
            ) : (
              <Treemap
                assets={category === 'realestate' ? assets : assets.filter((a) => a.category !== 'realestate')}
                onPick={handleTreemapPick}
                currency={currency}
              />
            )}
          </div>
          <div className="rounded-xl bg-ink-800/40 ring-1 ring-white/5 p-4 flex flex-col items-center">
            <h2 className="text-sm font-semibold text-slate-300 mb-3 self-start">
              자산군 비중
            </h2>
            {summary ? (
              (() => {
                // 부동산은 규모가 압도적이라 도넛(거래자산 비중)에서는 제외
                const donutCats = Object.fromEntries(
                  Object.entries(summary.byCategory || {}).filter(([k]) => k !== 'realestate')
                )
                const donutTotal = Object.values(donutCats).reduce((s, v) => s + v, 0)
                return (
                  <>
                    <DonutChart byCategory={donutCats} total={donutTotal} currency={currency} />
                    <div className="mt-4 w-full space-y-1.5">
                      {Object.entries(CATEGORY_META)
                        .filter(([key]) => key !== 'realestate')
                        .map(([key, m]) => (
                          <div key={key} className="flex items-center justify-between text-sm">
                            <span className="flex items-center gap-2 text-slate-300">
                              <span className="w-3 h-3 rounded-sm" style={{ background: m.color }} />
                              {m.label}
                            </span>
                            <span className="text-slate-400 tabular">
                              {donutTotal
                                ? (((donutCats[key] || 0) / donutTotal) * 100).toFixed(1)
                                : '0'}
                              %
                            </span>
                          </div>
                        ))}
                    </div>
                    <p className="mt-2 text-[11px] text-slate-500 self-start">
                      🏠 부동산({formatUSD(summary.byCategory?.realestate || 0)})은 규모가 커서 도넛에서 제외
                    </p>
                  </>
                )
              })()
            ) : (
              <Skeleton h={220} />
            )}
          </div>
        </section>

        {/* 국가별 / 섹터별 히트맵 */}
        <section className="rounded-xl bg-ink-800/40 ring-1 ring-white/5 p-4">
          {loading ? (
            <Skeleton h={400} />
          ) : (
            <Heatmap
              assets={category === 'realestate' ? assets : assets.filter((a) => a.category !== 'realestate')}
              onPick={handleHeatmapPick}
              currency={currency}
            />
          )}
        </section>

        {/* 글로벌 자산 규모 비교 (매크로 자산군) */}
        <MacroPanel currency={currency} />

        {/* 실시간 채권 금리 · 기준금리 */}
        <RatesPanel />
        </div>
        )}

        {/* ── 자금 흐름 탭 ── */}
        {tab === 'flows' && (
        <div className="space-y-4">
          <div className="flex items-center justify-end">
            <PeriodToggle value={flowPeriod} onChange={setFlowPeriod} />
          </div>
          <FlowMap period={flowPeriod} currency={currency} />
          <CycleChart />
          <CountryFlowChart period={flowPeriod} currency={currency} />
          <TopMovers period={flowPeriod} currency={currency} />
        </div>
        )}

        {/* ── 랭킹 탭 ── */}
        {tab === 'ranking' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <CategoryTabs value={category} onChange={(c) => { setCategory(c); setDrill(null) }} />
              {drill && (
                <button
                  onClick={() => setDrill(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm bg-blue-500/20 text-blue-200 ring-1 ring-blue-400/30 hover:bg-blue-500/30"
                  title="필터 해제"
                >
                  {drill.kind === 'country' ? '🗺️' : '🏭'}{' '}
                  {drill.kind === 'country' ? countryLabel(drill.value) : sectorLabel(drill.value)}
                  <span className="text-blue-300">✕</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-ink-800/80 ring-1 ring-white/10 text-sm text-slate-300 cursor-pointer select-none hover:ring-white/25">
                <input
                  type="checkbox"
                  checked={excludeRE}
                  onChange={(e) => setExcludeRE(e.target.checked)}
                  className="accent-blue-500"
                />
                🏠 부동산 제외
              </label>
              <PeriodToggle value={flowPeriod} onChange={setFlowPeriod} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="🔎 자산 검색 (예: Apple, BTC, 금)"
                className="px-3.5 py-1.5 rounded-full bg-ink-800/80 ring-1 ring-white/10 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-blue-500/50 w-full sm:w-64"
              />
            </div>
          </div>
          {loading ? (
            <Skeleton h={400} />
          ) : (
            <AssetTable
              assets={tableAssets}
              period={flowPeriod}
              onSelect={setSelectedAsset}
              rankField={excludeRE ? 'globalRankExRE' : 'globalRank'}
              currency={currency}
            />
          )}
          <p className="text-xs text-slate-500 leading-relaxed">
            데이터 출처: 주식 = 네이버 금융(한국·미국·중국·일본·홍콩 실시간 시총, 120개 중 102개) →
            네이버 미수록 유럽·인도·사우디·대만 본국 상장은 큐레이션 추정 · 가상화폐 = CoinGecko(실시간)
            · 금속 = 네이버 실시간 시세(USD/oz) × 지상 보유량(추정) · 채권/기준금리 = 네이버 실시간 ·
            원자재 = 원유·가스·구리(네이버)+곡물·소프트·알루미늄(야후)의 실시간 가격을 생산가치(추정)에
            반영, 철광석·니켈·리튬·우라늄은 추정. 부동산·매크로는 추정치이며, 투자 판단의 근거로
            사용하지 마세요.
          </p>
        </div>
        )}
      </main>

      <footer className="border-t border-white/5 py-6 text-center text-xs text-slate-600">
        Global Money Tracker · {assets.length}개 자산 추적 중 · 데이터는 60초마다 갱신
      </footer>

      {selectedAsset && (
        <AssetModal asset={selectedAsset} onClose={() => setSelectedAsset(null)} currency={currency} />
      )}
    </div>
  )
}

const TABS = [
  ['overview', '📊 개요'],
  ['flows', '💸 자금 흐름'],
  ['ranking', '📋 랭킹'],
]
function TabNav({ tab, onChange }) {
  return (
    <div className="flex gap-1 border-b border-white/10 overflow-x-auto">
      {TABS.map(([k, l]) => {
        const active = tab === k
        return (
          <button
            key={k}
            onClick={() => onChange(k)}
            className={`shrink-0 px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors ${
              active
                ? 'border-blue-500 text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            {l}
          </button>
        )
      })}
    </div>
  )
}

function SourceBadge({ label, status }) {
  const map = {
    ok: { c: 'text-emerald-400', dot: 'bg-emerald-400', t: '실시간' },
    fallback: { c: 'text-amber-400', dot: 'bg-amber-400', t: '캐시/추정' },
    estimate: { c: 'text-amber-400', dot: 'bg-amber-400', t: '추정' },
    pending: { c: 'text-slate-400', dot: 'bg-slate-400', t: '대기' },
  }
  const s = map[status] || map.pending
  return (
    <span className={`inline-flex items-center gap-1 ${s.c}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {label}: {s.t}
    </span>
  )
}

function Skeleton({ h }) {
  return (
    <div
      className="w-full rounded-lg bg-white/5 animate-pulse"
      style={{ height: h }}
    />
  )
}
