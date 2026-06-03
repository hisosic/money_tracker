// Cloudflare Worker — Global Money Tracker
//   fetch:    /api/* 를 KV 캐시에서 응답, 그 외는 Assets(dist) 서빙
//   scheduled(cron): 데이터 수집(runRefresh) + 배경 작업 1개 회전 갱신 → KV 저장
//   Express 서버(server/index.js)와 동일한 로직(server/core.js)을 공유한다.
import { macro } from '../server/data/macro.js'
import { stocks } from '../server/data/stocks.js'
import { metals } from '../server/data/metals.js'
import { commodities } from '../server/data/commodities.js'
import {
  runRefresh,
  assetsPayload,
  summaryPayload,
  flowsPayload,
  flowSeriesPayload,
} from '../server/core.js'
import { fetchNaverChanges, seedCodeCache, dumpCodeCache } from '../server/sources/naver.js'
import { fetchNaverCandleChanges } from '../server/sources/naverRates.js'
import { fetchYahooCommodities } from '../server/sources/yahooChart.js'
import { buildClassSeries } from '../server/sources/naverHistory.js'

// 배경 작업 TTL — isolate 메모리가 비영속이므로 타임스탬프를 KV(bg.ts)에 보관
const TTL = {
  nv: 30 * 60 * 1000, // 네이버 주식 기간변동률
  candle: 30 * 60 * 1000, // 금속·원자재 기간변동률
  ycom: 30 * 60 * 1000, // 야후 원자재
  cls: 6 * 60 * 60 * 1000, // 자산군 사이클(10년)
}

async function doRefresh(env) {
  const [bgRaw, prevRaw] = await Promise.all([
    env.KV.get('bg', 'json'),
    env.KV.get('data', 'json'),
  ])
  const bg = bgRaw || {
    naverChanges: {},
    candleChanges: {},
    yahooCom: {},
    codeCache: {},
    priceSnapshot: {},
    ts: {},
  }
  const prev = prevRaw || {}
  seedCodeCache(bg.codeCache) // 네이버 코드 재해석 호출 절약

  // 서브리퀘스트 한도 보호 — 한 번의 cron 에서 배경 작업은 가장 오래된 1개만
  const now = Date.now()
  const stale = []
  if (!bg.ts.nv || now - bg.ts.nv > TTL.nv) stale.push('nv')
  if (!bg.ts.candle || now - bg.ts.candle > TTL.candle) stale.push('candle')
  if (!bg.ts.ycom || now - bg.ts.ycom > TTL.ycom) stale.push('ycom')
  stale.sort((a, b) => (bg.ts[a] || 0) - (bg.ts[b] || 0))
  const job = stale[0]
  try {
    if (job === 'nv') {
      const m = await fetchNaverChanges(stocks)
      if (Object.keys(m).length) bg.naverChanges = m
      bg.ts.nv = now
    } else if (job === 'candle') {
      const m = await fetchNaverCandleChanges([...metals, ...commodities])
      if (Object.keys(m).length) bg.candleChanges = m
      bg.ts.candle = now
    } else if (job === 'ycom') {
      const m = await fetchYahooCommodities(commodities)
      if (Object.keys(m).length) bg.yahooCom = m
      bg.ts.ycom = now
    }
  } catch {
    /* 다음 cron 에서 재시도 */
  }

  // 메인 수집·조립 (Express 와 동일 로직)
  const { assets, sources, usdKrw, rates } = await runRefresh({
    priceSnapshot: bg.priceSnapshot,
    liveChanges: { m1: {}, m3: {}, m6: {}, y1: {} }, // Yahoo quote 는 401 — 네이버 변동률 사용
    naverChanges: bg.naverChanges,
    naverCandleChanges: bg.candleChanges,
    yahooCommodities: bg.yahooCom,
    prevCrypto: (prev.assets || []).filter((a) => a.category === 'crypto' && a.live),
  })

  // 자산군 사이클(10년) — 6시간마다
  let classSeries = prev.classSeries || null
  if (assets.length && (!bg.ts.cls || now - bg.ts.cls > TTL.cls)) {
    try {
      const s = await buildClassSeries(
        assets, stocks, metals, commodities,
        new Date().toISOString().slice(0, 7)
      )
      if (s?.months?.length) {
        classSeries = s
        bg.ts.cls = now
      }
    } catch {
      /* 직전 값 유지 */
    }
  }

  const data = {
    assets,
    updatedAt: new Date().toISOString(),
    sources,
    usdKrw,
    rates: rates || prev.rates || null, // 실패 시 직전 값 유지
    classSeries,
  }
  bg.codeCache = dumpCodeCache()
  await Promise.all([
    env.KV.put('data', JSON.stringify(data)),
    env.KV.put('bg', JSON.stringify(bg)),
  ])
  return data
}

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(doRefresh(env))
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const p = url.pathname

    if (!p.startsWith('/api/')) {
      // run_worker_first 가 /api/* 만 매칭하므로 보통 도달하지 않음 — 안전망
      return env.ASSETS ? env.ASSETS.fetch(request) : json({ error: 'not found' }, 404)
    }

    // 부트스트랩/수동 갱신 (REFRESH_KEY 시크릿 일치 시에만)
    if (p === '/api/__refresh') {
      const key = url.searchParams.get('key')
      if (env.REFRESH_KEY && key === env.REFRESH_KEY) {
        ctx.waitUntil(doRefresh(env))
        return json({ started: true })
      }
      return json({ error: 'unauthorized' }, 401)
    }

    const data =
      (await env.KV.get('data', 'json')) ||
      { assets: [], updatedAt: null, sources: {}, usdKrw: null, rates: null, classSeries: null }
    const cache = {
      assets: data.assets || [],
      updatedAt: data.updatedAt,
      sources: data.sources || {},
      usdKrw: data.usdKrw,
    }

    if (p === '/api/assets') return json(assetsPayload(cache, Object.fromEntries(url.searchParams)))
    if (p === '/api/summary') return json(summaryPayload(cache))
    if (p === '/api/flows') return json(flowsPayload(cache, url.searchParams.get('period')))
    if (p === '/api/flow-series') return json(flowSeriesPayload(cache))
    if (p === '/api/macro')
      return json({ note: '자산 클래스 단위 추정 규모 (참고용). 메인 시총 집계와 별개.', assets: macro })
    if (p === '/api/rates') return json(data.rates || { bonds: [], policy: [], updatedAt: null })
    if (p === '/api/class-series') return json(data.classSeries || { months: [], series: {} })
    if (p === '/api/health') return json({ ok: true, updatedAt: data.updatedAt, sources: data.sources })

    return json({ error: 'not found' }, 404)
  },
}
