# DuksanBI 표준원가 계산 시스템 (`stdcost`) 구축 계획서

본 문서는 **방식 C (MSSQL 저장 프로시저(SP) 중심의 일괄 배치 계산 방식)**를 기반으로, **원부재료비 · 가공비(직접노무비/제조경비) · 외주가공비 · 실제원가(재무) 대비 차이 분석**을 모두 포함하는 4개 독립 프로그램(`STDCOST_0001` ~ `STDCOST_0004`)의 단계별 구현 계획서입니다.

---

## 1. 시스템 아키텍처 및 데이터 흐름도

```mermaid
flowchart TD
    subgraph ERP["기존 ERP / 재무 DB (MSSQL)"]
        E1["품목/원부재료 마스터 & 입고단가"]
        E2["표준 BOM & 공정/외주 라우팅"]
        E3["월별 실제원가(재무) 결산 데이터"]
    end

    subgraph SP["MSSQL 저장 프로시저 (일괄 배치 엔진)"]
        SP1["1. DuksanBI_SP_STDCOST_SYNC_MASTER<br/>(기초마스터 스냅샷 이관)"]
        SP2["2. DuksanBI_SP_STDCOST_ROLLUP_BATCH<br/>(저단계 코드 산출 & 다단계 원가 적상)"]
        SP3["3. DuksanBI_SP_STDCOST_VARIANCE_BATCH<br/>(표준 vs 실제 가격/수량/조업도 차이 계산)"]
    end

    subgraph BI["DuksanBI 표준원가 모듈 (stdcost)"]
        P1["STDCOST_0001<br/>버전 · 표준단가 · 공정임율 관리"]
        P2["STDCOST_0002<br/>표준 BOM · 수율/공정 · 외주가공 관리"]
        P3["STDCOST_0003<br/>표준원가 일괄 배치 실행 & 원가명세서"]
        P4["STDCOST_0004<br/>표준 대 실제원가 차이 분석"]
    end

    E1 & E2 --> SP1
    SP1 --> P1 & P2
    P1 & P2 --> SP2
    SP2 --> P3
    P3 & E3 --> SP3
    SP3 --> P4
```

---

## 2. 4개 프로그램(`STDCOST_0001` ~ `STDCOST_0004`) 및 메뉴 구성

3-Tier ERP 메뉴 체계(**기능 `MenuFunction` ➔ 프로세스 `MenuProcess` ➔ 프로그램 `Menu`**)에 맞춰 다음과 같이 구성합니다.

| 순서 | 프로그램 코드 | 프로그램명 (화면명) | 소속 기능 ➔ 프로세스 | 표준 라우트 URL | 프론트엔드 컴포넌트 경로 | 백엔드 Server Action 경로 |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `STDCOST_0001` | **표준원가 버전 및 단가/임율 관리** | 표준원가 ➔ 기준정보 관리 | `/user-dashboard/stdcost/stdcost-0001` | `src/components/erp/screens/stdcost/stdcost-0001-screen.tsx` | `src/app/actions/stdcost/stdcost-0001.ts` |
| **2** | `STDCOST_0002` | **표준 BOM 및 공정/외주 기준 관리** | 표준원가 ➔ 기준정보 관리 | `/user-dashboard/stdcost/stdcost-0002` | `src/components/erp/screens/stdcost/stdcost-0002-screen.tsx` | `src/app/actions/stdcost/stdcost-0002.ts` |
| **3** | `STDCOST_0003` | **표준원가 적상(배치) 및 원가명세서** | 표준원가 ➔ 원가계산 및 분석 | `/user-dashboard/stdcost/stdcost-0003` | `src/components/erp/screens/stdcost/stdcost-0003-screen.tsx` | `src/app/actions/stdcost/stdcost-0003.ts` |
| **4** | `STDCOST_0004` | **표준원가 대 실제원가 차이분석** | 표준원가 ➔ 원가계산 및 분석 | `/user-dashboard/stdcost/stdcost-0004` | `src/components/erp/screens/stdcost/stdcost-0004-screen.tsx` | `src/app/actions/stdcost/stdcost-0004.ts` |

---

## 3. 데이터베이스 스키마 (`prisma/stdcost/stdcost.prisma`) 및 계산 수식

### 3.1 핵심 테이블 7종
1. **`DuksanBI_StdCostVersion` (표준원가 버전 마스터)**
   - `versionCode` (PK, 예: `2026-H1-STD`, `2026-Q2-SIM`), `versionName`, `baseYear` (`2026`), `baseHalf` (`H1`/`H2`), `status` (`DRAFT` 작성중 / `CALCULATED` 계산완료 / `CONFIRMED` 확정마감)
   - 기준환율(`usdRate`, `eurRate`, `jpyRate`, `cnyRate`), 최종 배치 실행일시(`lastCalculatedAt`), 확정자/확정일시
2. **`DuksanBI_StdMaterialPrice` (원부재료 및 품목 표준단가)**
   - `versionCode`, `itemCode`, `itemName`, `itemType` (`RAW` 원재료 / `SUB` 부재료 / `HALF` 반제품 / `FIN` 완제품), `spec`, `unit`
   - `currency` (`KRW`, `USD`, `JPY`, `EUR`), `foreignUnitPrice` (외화단가), `exchangeRate` (적용환율), `importDutyRate` (부대비용률 %), `stdUnitPriceKrw` (원화 표준단가)
3. **`DuksanBI_StdCostCenterRate` (공정/작업장별 표준 임율 및 제조경비율)**
   - `versionCode`, `workCenterCode`, `workCenterName`, `timeUnit` (`MH` 인시 / `MCH` 기계시)
   - `directLaborRate` (시간당 직접노무비), `varOverheadRate` (시간당 변동제조경비), `fixOverheadRate` (시간당 고정제조경비), `stdMonthlyHours` (월 표준조업시간)
4. **`DuksanBI_StdBomRouting` (표준 BOM 소요량 · 수율 · 공정시간 · 외주가공비)**
   - `versionCode`, `parentItemCode` (모품목), `childItemCode` (자품목), `seqNo`
   - **원부재료 요소**: `netQty` (정미소요량), `lossRate` (Loss율 %), `yieldRate` (표준수율 %), `stdInputQty` (표준투입소요량)
   - **가공/외주 요소**: `workCenterCode` (작업공정), `stdWorkHours` (단위당 표준작업시간), `isOutsourced` (외주여부), `outsourceVendor` (외주처), `outsourceUnitCost` (단위당 외주가공단가)
5. **`DuksanBI_StdCostRollupResult` (SP 다단계 원가 적상 결과 테이블)**
   - `versionCode`, `itemCode`, `itemName`, `itemType`, `lowLevelCode` (0: 완제품 ~ N: 원재료), `yieldRate`
   - **당단계(Single-Level) 원가**: `slMaterialCost`, `slLaborCost`, `slVarOverheadCost`, `slFixOverheadCost`, `slOutsourceCost`
   - **누적(Multi-Level) 표준원가**: `mlMaterialCost` (원부재료비), `mlLaborCost` (직접노무비), `mlVarOverheadCost` (변동제조경비), `mlFixOverheadCost` (고정제조경비), `mlOutsourceCost` (외주가공비), **`totalStdUnitCost` (최종 표준원가 단가)**
6. **`DuksanBI_StdVsActualVariance` (SP 표준 vs 실제원가 차이분석 결과 테이블)**
   - `versionCode`, `yearMonth` (귀속연월), `itemCode`, `itemName`, `itemType`, `actualProdQty` (실제생산량)
   - **단가 및 금액 비교**: `stdUnitCost` vs `actualUnitCost`, `stdTotalCost` vs `actualTotalCost`
   - **원가 요소별 차이**: `matVariance` (재료비차이), `laborVariance` (노무비차이), `overheadVariance` (경비차이), `outsourceVariance` (외주가공비차이)
   - **원인별 3대 차이 분해**:
     - `priceVariance` (**가격/임율 차이** = $(실제단가 - 표준단가) \times 실제투입량$)
     - `usageVariance` (**수량/수율 차이** = $(실제투입량 - 표준허용투입량) \times 표준단가$)
     - `volumeVariance` (**조업도/능률 차이** = 고정제조경비 배부차이 및 작업능률 차이)
     - `totalVariance` (**총원가차이** = `actualTotalCost - stdTotalCost`)
7. **`DuksanBI_StdBatchJobLog` (SP 배치 실행 이력)**
   - `id`, `procName`, `versionCode`, `yearMonth`, `status` (`SUCCESS` / `FAILED`), `processedCount`, `durationMs`, `message`, `executedBy`, `executedAt`

---

## 4. MSSQL 저장 프로시저(SP) 3종 설계

1. **`dbo.DuksanBI_SP_STDCOST_SYNC_MASTER (@TargetVersionCode, @SourceVersionCode, @ExecutedBy)`**
   - 이전 버전 복사 또는 환율 변경 시 원부재료 표준단가·공정 임율·표준 BOM을 일괄 복사/동기화합니다.
2. **`dbo.DuksanBI_SP_STDCOST_ROLLUP_BATCH (@VersionCode, @ExecutedBy)`**
   - **1단계 (Low-Level Code 산출)**: BOM 트리를 탐색하여 각 품목의 최대 깊이(`lowLevelCode`)를 산출 (완제품 `0` ➔ 반제품 `1..N-1` ➔ 원부재료 `N`).
   - **2단계 (원부재료 표준단가 확정)**: `원화표준단가 = 외화단가 × 적용환율 × (1 + 부대비용률/100)`.
   - **3단계 (Bottom-Up 단계별 적상 루프)**:
     - $\text{표준투입량} = \frac{\text{정미소요량} \times (1 + \text{Loss율}/100)}{\text{수율}/100}$
     - $\text{자품목 재료비/누적원가} = \sum (\text{자품목 누적원가} \times \text{표준투입량})$
     - $\text{당단계 가공비} = \text{표준작업시간} \times (\text{직접노무비율} + \text{변동경비율} + \text{고정경비율})$
     - $\text{당단계 외주가공비} = \text{외주가공단가}$
   - **4단계**: 결과를 `DuksanBI_StdCostRollupResult`에 일괄 Upsert하고 `DuksanBI_StdBatchJobLog`에 실행시간·건수를 기록합니다.
3. **`dbo.DuksanBI_SP_STDCOST_VARIANCE_BATCH (@VersionCode, @YearMonth, @ExecutedBy)`**
   - 확정된 표준원가(`DuksanBI_StdCostRollupResult`)와 귀속연월의 실제원가 데이터를 대조하여 가격차이(`priceVariance`), 수량/수율차이(`usageVariance`), 조업도/능률차이(`volumeVariance`)를 일괄 산출합니다.

---

## 5. 단계별 구현 순서 (Step 1 ~ Step 5 상세 로드맵)

### ✅ Step 1. DB 스키마 & MSSQL 저장 프로시저(SP) & 4개 프로그램 메뉴 기반 구축 (완료)
- [x] `prisma/stdcost/stdcost.prisma` 생성 및 Prisma Client 타입 생성 (`npm run db:generate`)
- [x] `src/app/actions/stdcost/stdcost-setup.ts`: MSSQL 테이블 7종 및 저장 프로시저 3종(`DuksanBI_SP_STDCOST_SYNC_MASTER`, `DuksanBI_SP_STDCOST_ROLLUP_BATCH`, `DuksanBI_SP_STDCOST_VARIANCE_BATCH`) 자동 생성 및 초기 시드 데이터 구성
- [x] 3-Tier 메뉴 트리(`표준원가 ➔ 기준정보 관리 / 원가계산 및 분석`)에 `STDCOST_0001` ~ `STDCOST_0004` 자동 등록

### ✅ Step 2. `STDCOST_0001` — 표준원가 버전 및 단가/임율 관리 구현 (완료)
- [x] **백엔드 (`src/app/actions/stdcost/stdcost-0001.ts`)**:
  - 버전 목록/상세 조회, 신규 버전 생성(이전 버전 복제 SP `DuksanBI_SP_STDCOST_SYNC_MASTER` 호출 지원), 환율 변경 및 원화단가 일괄 재계산 SP 실행, 버전 확정(Lock) 처리
  - 품목/원부재료 표준단가(`DuksanBI_StdMaterialPrice`) 추가·수정·삭제
  - 공정/작업장별 표준 임율(`DuksanBI_StdCostCenterRate`) 추가·수정·삭제
- [x] **프론트엔드 (`src/components/erp/screens/stdcost/stdcost-0001-screen.tsx`)**:
  - 상단 버전 선택 바 & 기준환율(`USD`, `EUR`, `JPY`, `CNY`) 설정 패널 + `[환율 일괄 적용(SP)]` / `[신규 버전 복제 생성]` / `[버전 확정]` 버튼
  - 탭 1: **원부재료 및 품목 표준단가 그리드** (외화단가·부대비용률 입력 시 원화 표준단가 자동 계산, 신규 품목 등록/수정/삭제)
  - 탭 2: **공정(코스트센터)별 표준 임율 및 제조경비 배부율 그리드** (시간당 직접노무비, 변동제조경비, 고정제조경비, 월 표준조업시간 편집)

### ✅ Step 3. `STDCOST_0002` — 표준 BOM · 수율/공정시간 · 외주가공비 관리 구현 (완료)
- [x] **백엔드 (`src/app/actions/stdcost/stdcost-0002.ts`)**:
  - 모품목(완제품/반제품)별 다단계 표준 BOM 및 공정/외주 라우팅(`DuksanBI_StdBomRouting`) 조회·추가·수정·삭제
- [x] **프론트엔드 (`src/components/erp/screens/stdcost/stdcost-0002-screen.tsx`)**:
  - 좌측: **완제품/반제품 모품목 리스트 & 다단계 BOM 트리 뷰**
  - 우측: **자품목 소요량(정미소요량, Loss율, 표준수율 ➔ 표준투입소요량 자동 산출) 및 공정시간·외주가공단가 편집 그리드**

### ✅ Step 4. `STDCOST_0003` — 표준원가 적상(SP 일괄 배치) 실행 및 원가명세서 조회 구현 (완료)
- [x] **백엔드 (`src/app/actions/stdcost/stdcost-0003.ts`)**:
  - `[SP 일괄 원가 적상 실행]` (`EXEC dbo.DuksanBI_SP_STDCOST_ROLLUP_BATCH`) 액션 및 배치 실행 로그(`DuksanBI_StdBatchJobLog`) 조회
  - 품목별 표준원가 적상 결과(`DuksanBI_StdCostRollupResult`) 및 하위 BOM 원가 전개 내역 조회
- [x] **프론트엔드 (`src/components/erp/screens/stdcost/stdcost-0003-screen.tsx`)**:
  - 상단 **SP 배치 실행 콘솔 카드** (최근 실행일시, 소요시간(ms), 처리건수, `[표준원가 일괄 적상(SP) 실행]` 버튼)
  - **품목별 표준원가 집계표** (저단계 코드 `LowLevelCode`, 당단계 원가 vs 누적 원가 5대 요소: 원부재료비 / 직접노무비 / 변동제조경비 / 고정제조경비 / 외주가공비 / 총표준단가)
  - 선택한 품목의 **원가 구성비 차트 & 다단계 원가명세서 상세 패널**

### ✅ Step 5. `STDCOST_0004` — 표준원가 대 실제원가(재무) 차이분석 구현 (완료)
- [x] **백엔드 (`src/app/actions/stdcost/stdcost-0004.ts`)**:
  - `[SP 차이분석 배치 실행]` (`EXEC dbo.DuksanBI_SP_STDCOST_VARIANCE_BATCH`) 액션 및 귀속연월별 차이분석 결과(`DuksanBI_StdVsActualVariance`) 조회
- [x] **프론트엔드 (`src/components/erp/screens/stdcost/stdcost-0004-screen.tsx`)**:
  - 귀속연월 선택 & `[실제원가 차이분석(SP) 배치 실행]` 버튼
  - **4대 원가차이 요약 KPI 카드** (총원가차이, 가격/임율차이 `Price Variance`, 수량/수율차이 `Usage/Yield Variance`, 조업도/능률차이 `Volume Variance` — 유리 `[F]` / 불리 `[U]` 배지 표시)
  - 품목별 표준원가 vs 실제원가 비교 차트 및 상세 차이분석 그리드
  - `ErpWorkspace` (`src/components/erp/erp-workspace.tsx`) 및 개별 라우트 페이지에 `STDCOST_0001` ~ `STDCOST_0004` 4개 화면 최종 연결
