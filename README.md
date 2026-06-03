# 🌍 Global Money Tracker

전 세계 자산의 시가총액 흐름을 한눈에 보는 대시보드입니다.
**주식(국가·종목별, ~120종) · 가상화폐(종목별) · ETF(AUM 기준) · 귀금속 · 원자재** 등 약 200개 자산을 통합 랭킹으로 추적하며,
**부동산·채권·통화량 등 글로벌 매크로 자산군**은 별도 규모 비교 패널로 보여줍니다.

![stack](https://img.shields.io/badge/React-18-61dafb) ![stack](https://img.shields.io/badge/Vite-5-646cff) ![stack](https://img.shields.io/badge/Tailwind-3-38bdf8) ![stack](https://img.shields.io/badge/Express-4-000)

## 주요 기능

- **3개 탭 레이아웃** — 한 화면에 모두 쌓지 않고 **📊 개요 / 💸 자금 흐름 / 📋 랭킹**으로 분리(선택 탭 유지). 트리맵·히트맵 클릭 시 자동으로 랭킹 탭으로 이동하며 필터 적용
  - **개요**: 요약 카드 · 시총 트리맵 · 자산군 도넛 · 국가/섹터 히트맵 · 글로벌 자산 규모 비교
  - **자금 흐름**: 기간 토글 · 허브 상세 흐름(자산군→상위 종목) · 국가 시총 막대 · 급등/급락
  - **랭킹**: 카테고리/국가/섹터 필터 · 검색 · 정렬 가능한 자산 테이블

- **통합 랭킹 테이블** — 모든 자산을 시가총액 순으로 정렬, 컬럼별 정렬·검색·카테고리 필터
- **실시간 자금 흐름도 3종** (Canvas 파티클 애니메이션, 24h 모멘텀 기반 추정, `/api/flows`)
  - **자금 흐름(허브 · 상세)** — 2단계 방사형: 중앙 "글로벌 자본" → 자산군 → 자산군별 상위 종목. 유입 초록 / 유출 빨강, 흐름 크기에 따라 입자 밀도·속도 변화
  - **국가별 자금 시총 (막대그래프)** — 가로 막대 = 현재 시가총액(USD), 시총 내림차순(상위 12개국). 막대색 = 선택 기간 변동 방향(상승 초록/하락 빨강), 점선 마커 = 선택 기간 전 시총, 막대 끝 라벨 = 현재 시총 + 변동률. **막대 호버 시 그 나라 종목별 등락 분해 툴팁**(상승/하락 기여 종목 + 변동률 + 기여 금액). 종목 데이터는 `/api/assets` 국가별 그룹핑
  - **기간 토글 (24시간 / 1개월 / 3개월 / 6개월 / 1년)** — 세그먼트 토글 하나로 세 흐름도가 동시에 전환. 허브-스포크·회전 흐름은 해당 기간 단일 기준으로, 라인 차트는 24시간~선택 기간 구간만 표시 (`/api/flows?period=24h|1m|3m|6m|1y`)
  - 기간 변동률은 **실시간**(Yahoo range 차트 · CoinGecko 24h·30d·200d·1y) 우선, 실패 시 **큐레이션 기간별 추정치**(`server/data/changes.js`)로 폴백
- **트리맵** — 시가총액 비중을 면적으로 시각화 (D3)
- **국가별 / 섹터별 히트맵** — 색상 강도+면적 이중 인코딩, 국기 표시, 차원 토글 (D3)
- **글로벌 자산 규모 비교** — 부동산($330T)·채권·통화량·주식·금·ETF·코인을 자산군 단위로 비교하는 막대 패널 (개별 종목과 스케일이 달라 분리)
- **도넛 차트** — 자산군별(주식/코인/ETF/금속/원자재) 비중
- **실시간 + 큐레이션 하이브리드 데이터** (모두 API 키 불필요)
  - 한국 주식: [네이버 금융](https://finance.naver.com/) — 실시간 시가총액(KRW) + USD/KRW 환율 → USD 환산. 한국 종목(`.KS`/`.KQ`)은 네이버를 최우선 사용
  - 미국/해외 주식·ETF: [Yahoo Finance](https://finance.yahoo.com/) 비공식 API + (선택)FMP — **실시간 시가총액**(현지통화 → USD 환율 변환) + 가격 + 24h 변동률
  - 종목 시총 해석 우선순위: `네이버(한국) → FMP(미국) → Yahoo 시총 → Yahoo 가격×주식수 → Stooq → 큐레이션`
  - 가상화폐: [CoinGecko](https://www.coingecko.com/) 무료 API(실시간 시총) → 막히면 네이버 코인(업비트 기반, KRW→USD) → 큐레이션 폴백
  - 금속: [Stooq](https://stooq.com/) 실시간 가격 × 지상 보유량(추정)
  - 원자재·매크로: 큐레이션된 추정치 (실시간 시총 개념이 없거나 거래 시세가 없음)
  - 헤더의 소스 배지로 자산군별 `실시간 / 캐시·추정` 상태를 표시
- **국가별 부동산** — 랭킹에 국가별 부동산 총액(추정) 포함(`server/data/realestate.js`). 부동산은 실시간 API가 없어 Savills·한국은행·Fed 등 공개 추정치 사용. 규모가 압도적이라 도넛/트리맵/히트맵(전체)·흐름에서는 제외하고 랭킹·요약·필터에만 반영
- **드릴다운** — 트리맵 타일 클릭 → 해당 자산군 필터 / 히트맵 타일 클릭 → 해당 국가·섹터 필터(필터 칩으로 해제). 클릭 시 테이블로 스크롤
- **자산 상세 모달** — 테이블 행 클릭 → 시총·가격 + 기간별 변동률(발산형 막대), ESC/바깥 클릭으로 닫기
- **🚀 급등·급락 (Top Movers)** — 선택 기간 기준 전 자산 급등/급락 상위 6 종목
- **기간 토글 연동** — 자금 흐름·시총 차트뿐 아니라 **랭킹 테이블의 변동 컬럼**도 선택 기간(24h~1년)으로 전환
- **UI 상태 유지** — 카테고리·기간·검색어를 localStorage에 저장(새로고침 유지)
- **자동 갱신** — 서버 3분 / 프론트 60초 + **수동 새로고침 버튼**, "N분 전" 상대 시간 표시
- API 키 없이 즉시 동작

## 빠른 시작

```bash
npm install
npm run dev
```

- 프론트엔드: http://localhost:5173
- API 서버: http://localhost:8787 (Vite가 `/api`를 프록시)

### (선택) 주식 실시간 정확도 향상 — FMP 키

`.env.example`을 `.env`로 복사하고 [Financial Modeling Prep](https://site.financialmodelingprep.com/developer/docs) 무료 키를 넣으면, 주식/ETF 시가총액을 FMP 실시간으로 우선 사용합니다(키 없으면 Yahoo→Stooq→큐레이션 자동 폴백).

```bash
cp .env.example .env   # FMP_API_KEY=... 입력
```

서버가 `.env`를 자동 로드합니다(별도 의존성 없음).

## 프로덕션 빌드

```bash
npm run build   # 프론트엔드를 dist/ 로 빌드
npm start       # Express가 API + 정적 파일 서빙 (http://localhost:8787)
```

## Cloudflare Workers 배포

Express 와 동일한 로직(`server/core.js`)을 공유하는 Worker(`worker/index.js`)가 포함되어 있습니다.
정적 프론트는 Assets 바인딩, `/api/*` 는 KV 캐시, 데이터는 cron(5분)으로 갱신됩니다.

```bash
# 로컬에서 직접 배포 (CLOUDFLARE_API_TOKEN 필요)
npm run deploy
```

GitHub Actions 자동 배포 (`.github/workflows/deploy.yml`) — main push 시 배포:
1. repo Secrets 에 `CLOUDFLARE_API_TOKEN`(Workers·KV·Zone 권한, **IP 제한 없이** 발급), `CLOUDFLARE_ACCOUNT_ID` 등록
2. KV 네임스페이스(`MONEY_TRACKER_KV`)는 워크플로가 자동 생성/연결
3. 커스텀 도메인 `gmt.bom.ai.kr` 은 `wrangler.toml` routes 로 배포 시 자동 연결 (토큰에 zone 권한 필요)
4. 수동 갱신: `wrangler secret put REFRESH_KEY` 후 `GET /api/__refresh?key=<값>`

## API

| 엔드포인트 | 설명 |
|---|---|
| `GET /api/assets?category=&q=` | 자산 목록 (카테고리/검색 필터) |
| `GET /api/summary` | 자산군별 합계 + 총 시가총액 |
| `GET /api/health` | 헬스체크 + 데이터 소스 상태 |

## 구조

```
money_tracker/
├─ server/                  # Express API (메모리 캐시 + 3분 갱신)
│  ├─ index.js              # 라우트 + 데이터 종합
│  ├─ sources/              # CoinGecko, Stooq 페처
│  └─ data/                 # 주식·금속·원자재 큐레이션 데이터셋
├─ src/                     # React 프론트엔드
│  ├─ components/           # Treemap, DonutChart, AssetTable, CategoryTabs
│  ├─ utils/format.js       # 포맷·색상·플래그 유틸
│  └─ App.jsx
└─ vite.config.js
```

## 데이터셋 확장하기

새 종목을 추가하려면 `server/data/` 의 해당 파일을 편집하세요.

- 주식: `stooqSymbol` + `shares` 를 넣으면 실시간 가격으로 시총이 재계산됩니다. 없으면 `baseMarketCap` 정적값 사용.
- 금속: `aboveGroundTonnes` × 가격(oz) 로 시총 계산.

## ⚠️ 면책

시가총액 기준값은 공개 추정치이며 실시간 정확도를 보장하지 않습니다. 원자재는 "연간 생산 가치(추정)"입니다. **투자 판단의 근거로 사용하지 마세요.**
