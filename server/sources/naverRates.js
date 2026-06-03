// 네이버 실시간(일부 10분 지연) 채권 금리 + 중앙은행 기준금리
//   majors 엔드포인트 한 번 호출로 bond/standardInterest 그룹을 모두 받는다.
//   주의: 채권은 '시가총액'이 아니라 '수익률(%)' 지표다. (시장 규모는 실시간 소스 없음)
const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

// nationType(ISO-3 유사) → ISO-2 (국기/라벨용)
const NATION = {
  USA: 'us', KOR: 'kr', JPN: 'jp', DEU: 'de', CHN: 'cn',
  GBR: 'gb', EUR: 'eu', EMU: 'eu', EUZ: 'eu', FRA: 'fr',
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
  if (!res.ok) throw new Error(`naver rates ${res.status}`)
  return res.json()
}

function mapItem(x) {
  const value = Number(String(x.closePrice).replace(/,/g, ''))
  if (!Number.isFinite(value)) return null
  const chg = Number(String(x.fluctuations).replace(/,/g, ''))
  const dir = x.fluctuationsType?.name || null // RISING | FALLING | UNCHANGED
  return {
    name: x.name,
    code: x.reutersCode || x.symbolCode || null,
    country: NATION[x.nationType] || null,
    value, // 금리 (%)
    change: Number.isFinite(chg) ? chg : null, // 절대 변동 (%포인트). bp = change*100
    dir,
    realtime: x.priceDataType === 'REALTIME' || x.delayTimeName === '실시간',
    delay: x.delayTimeName || null,
    at: x.localTradedAt || null,
  }
}

// 실시간 현물 시세 (USD) — 금속·원자재 공용. majors(metals) 우선, 없으면 개별 prices.
//   items: [{ symbol, naver }]. 반환: { [symbol]: { priceUsd, change24h } }
export async function fetchNaverSpotPrices(items) {
  const out = {}
  const metals = items // 변수명 유지 (필터/매핑 동일)
  const byReuters = {}
  try {
    const j = await getJson(
      'https://m.stock.naver.com/front-api/marketIndex/majors?category=metals'
    )
    for (const x of j?.result?.metals || []) {
      if (x.reutersCode) byReuters[x.reutersCode] = x
    }
  } catch {
    /* majors 실패 시 개별 prices 로 폴백 */
  }
  await Promise.all(
    metals
      .filter((m) => m.naver)
      .map(async (m) => {
        let x = byReuters[m.naver]
        if (!x) {
          try {
            const pj = await getJson(
              `https://m.stock.naver.com/front-api/marketIndex/prices?category=metals&reutersCode=${encodeURIComponent(
                m.naver
              )}&page=1&pageSize=10`
            )
            x = Array.isArray(pj?.result) ? pj.result[0] : null
          } catch {
            x = null
          }
        }
        if (!x) return
        const price = Number(String(x.closePrice).replace(/,/g, ''))
        const chg = Number(String(x.fluctuationsRatio).replace(/,/g, ''))
        if (Number.isFinite(price) && price > 0) {
          out[m.symbol] = { priceUsd: price, change24h: Number.isFinite(chg) ? chg : null }
        }
      })
  )
  return out
}

// 일봉 시리즈로 실제 기간 변동률(%) 계산 — 금속·원자재 공용.
//   marketIndex/prices 는 pageSize<=50, 최신→과거(newest-first). page 로 페이지네이션.
//   50×6=300캔들 ≈ 1.2년 → 1년(252거래일)까지 커버. 부족 시 가장 오래된 값으로 클램프.
const METAL_OFFSETS = { c1m: 21, c3m: 63, c6m: 126, c1y: 252 }
const METAL_PAGES = 6
export async function fetchNaverCandleChanges(metals) {
  const out = {}
  await Promise.all(
    metals
      .filter((m) => m.naver)
      .map(async (m) => {
        const pages = await Promise.all(
          Array.from({ length: METAL_PAGES }, (_, i) =>
            getJson(
              `https://m.stock.naver.com/front-api/marketIndex/prices?category=metals&reutersCode=${encodeURIComponent(
                m.naver
              )}&page=${i + 1}&pageSize=50`
            )
              .then((j) => (Array.isArray(j?.result) ? j.result : []))
              .catch(() => [])
          )
        )
        // 페이지 순서대로 이어붙이면 newest-first
        const closes = pages
          .flat()
          .map((x) => Number(String(x.closePrice).replace(/,/g, '')))
          .filter((v) => Number.isFinite(v) && v > 0)
        if (closes.length < 2) return
        const latest = closes[0]
        const o = {}
        for (const [k, off] of Object.entries(METAL_OFFSETS)) {
          const idx = Math.min(off, closes.length - 1)
          if (idx <= 0) continue
          const past = closes[idx]
          if (past > 0) o[k] = ((latest - past) / past) * 100
        }
        out[m.symbol] = o
      })
  )
  return out
}

export async function fetchNaverRates() {
  const j = await getJson(
    'https://m.stock.naver.com/front-api/marketIndex/majors?category=bond'
  )
  const r = j?.result || {}
  const pick = (g) => (Array.isArray(r[g]) ? r[g].map(mapItem).filter(Boolean) : [])
  return {
    bonds: pick('bond'), // 국채 10년 수익률
    policy: pick('standardInterest'), // 중앙은행 기준금리
    updatedAt: new Date().toISOString(),
  }
}
