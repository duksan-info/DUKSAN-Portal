"use server";

import { getPrisma } from "@/lib/db";
import { assertStdCostDatabaseAccess } from "@/lib/stdcost-auth";

const initializedDatabases = new Set<string>();
const initializingPromises = new Map<string, Promise<void>>();
const STDCOST_SETUP_VERSION = "v20261215_duksanportal_sp_rename";

/**
 * 표준원가 모듈(stdcost) Step 1 기반 구축:
 * 1) 7개 표준원가 테이블 자동 생성 보장 (DDL)
 * 2) 3개 MSSQL 저장 프로시저(SP) 생성/보장 (DuksanPortal_SP_STDCOST_SYNC_MASTER, DuksanPortal_SP_STDCOST_ROLLUP_BATCH, DuksanPortal_SP_STDCOST_VARIANCE_BATCH)
 * 3) 3-Tier 메뉴(표준원가 -> 기준정보 관리 / 원가계산 및 분석 / ERP자료 조회) 및 7개 프로그램(STDCOST_0001 ~ 0007) 등록 보장
 * 4) 초기 샘플 데이터 시드 및 SP 최초 1회 배치 실행
 */
export async function ensureStdCostInfrastructure(
  dbKey: string = "default",
  force: boolean = false
) {
  // "use server" 파일의 export 함수는 클라이언트에서 직접 호출 가능하므로,
  // 로그인 세션이 없거나 세션과 다른 DB(dbKey)를 요청하면 DDL/시드 실행 전에 거부합니다.
  await assertStdCostDatabaseAccess(dbKey);

  const cacheKey = `${dbKey}:${STDCOST_SETUP_VERSION}`;
  if (!force && initializedDatabases.has(cacheKey)) {
    return;
  }

  const inflight = initializingPromises.get(cacheKey);
  if (!force && inflight) {
    await inflight;
    return;
  }

  const runPromise = (async () => {
    const db = getPrisma(dbKey);

    try {
    // 1. 7개 표준원가 테이블 DDL 보장
    await db.$executeRawUnsafe(`
      IF OBJECT_ID('dbo.DuksanPortal_StdCostVersion', 'U') IS NULL
      BEGIN
        CREATE TABLE dbo.DuksanPortal_StdCostVersion (
          versionCode NVARCHAR(50) NOT NULL PRIMARY KEY,
          versionName NVARCHAR(200) NOT NULL,
          baseYear NVARCHAR(10) NOT NULL,
          baseHalf NVARCHAR(10) NOT NULL DEFAULT 'H1',
          status NVARCHAR(30) NOT NULL DEFAULT 'DRAFT',
          usdRate FLOAT NOT NULL DEFAULT 1380,
          eurRate FLOAT NOT NULL DEFAULT 1490,
          jpyRate FLOAT NOT NULL DEFAULT 9.2,
          cnyRate FLOAT NOT NULL DEFAULT 192,
          remark NVARCHAR(500) NULL,
          lastCalculatedAt DATETIME2 NULL,
          confirmedBy NVARCHAR(100) NULL,
          confirmedAt DATETIME2 NULL,
          createdAt DATETIME2 NOT NULL DEFAULT GETDATE(),
          updatedAt DATETIME2 NOT NULL DEFAULT GETDATE()
        );
      END
    `);

    await db.$executeRawUnsafe(`
      IF OBJECT_ID('dbo.DuksanPortal_StdMaterialPrice', 'U') IS NULL
      BEGIN
        CREATE TABLE dbo.DuksanPortal_StdMaterialPrice (
          id NVARCHAR(100) NOT NULL PRIMARY KEY,
          versionCode NVARCHAR(50) NOT NULL,
          itemCode NVARCHAR(50) NOT NULL,
          itemName NVARCHAR(200) NOT NULL,
          itemType NVARCHAR(20) NOT NULL,
          spec NVARCHAR(200) NULL,
          unit NVARCHAR(20) NOT NULL DEFAULT 'KG',
          currency NVARCHAR(10) NOT NULL DEFAULT 'KRW',
          foreignUnitPrice FLOAT NOT NULL DEFAULT 0,
          exchangeRate FLOAT NOT NULL DEFAULT 1,
          importDutyRate FLOAT NOT NULL DEFAULT 0,
          stdUnitPriceKrw FLOAT NOT NULL DEFAULT 0,
          vendorName NVARCHAR(200) NULL,
          remark NVARCHAR(500) NULL,
          updatedAt DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT UQ_DuksanPortal_StdMaterialPrice_Ver_Item UNIQUE (versionCode, itemCode)
        );
        CREATE INDEX IX_DuksanPortal_StdMaterialPrice_Ver ON dbo.DuksanPortal_StdMaterialPrice(versionCode);
      END
    `);

    await db.$executeRawUnsafe(`
      IF OBJECT_ID('dbo.DuksanPortal_StdCostCenterRate', 'U') IS NULL
      BEGIN
        CREATE TABLE dbo.DuksanPortal_StdCostCenterRate (
          id NVARCHAR(100) NOT NULL PRIMARY KEY,
          versionCode NVARCHAR(50) NOT NULL,
          workCenterCode NVARCHAR(50) NOT NULL,
          workCenterName NVARCHAR(200) NOT NULL,
          timeUnit NVARCHAR(20) NOT NULL DEFAULT 'MH',
          directLaborRate FLOAT NOT NULL DEFAULT 0,
          varOverheadRate FLOAT NOT NULL DEFAULT 0,
          fixOverheadRate FLOAT NOT NULL DEFAULT 0,
          stdMonthlyHours FLOAT NOT NULL DEFAULT 1600,
          remark NVARCHAR(500) NULL,
          updatedAt DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT UQ_DuksanPortal_StdCostCenterRate_Ver_WC UNIQUE (versionCode, workCenterCode)
        );
        CREATE INDEX IX_DuksanPortal_StdCostCenterRate_Ver ON dbo.DuksanPortal_StdCostCenterRate(versionCode);
      END
    `);

    await db.$executeRawUnsafe(`
      IF OBJECT_ID('dbo.DuksanPortal_StdBomRouting', 'U') IS NULL
      BEGIN
        CREATE TABLE dbo.DuksanPortal_StdBomRouting (
          id NVARCHAR(100) NOT NULL PRIMARY KEY,
          versionCode NVARCHAR(50) NOT NULL,
          parentItemCode NVARCHAR(50) NOT NULL,
          childItemCode NVARCHAR(50) NOT NULL,
          seqNo INT NOT NULL DEFAULT 1,
          netQty FLOAT NOT NULL DEFAULT 1,
          lossRate FLOAT NOT NULL DEFAULT 0,
          yieldRate FLOAT NOT NULL DEFAULT 100,
          stdInputQty FLOAT NOT NULL DEFAULT 1,
          workCenterCode NVARCHAR(50) NULL,
          stdWorkHours FLOAT NOT NULL DEFAULT 0,
          isOutsourced BIT NOT NULL DEFAULT 0,
          outsourceVendor NVARCHAR(200) NULL,
          outsourceUnitCost FLOAT NOT NULL DEFAULT 0,
          remark NVARCHAR(500) NULL,
          updatedAt DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT UQ_DuksanPortal_StdBomRouting_Ver_Parent_Child UNIQUE (versionCode, parentItemCode, childItemCode)
        );
        CREATE INDEX IX_DuksanPortal_StdBomRouting_Ver_Parent ON dbo.DuksanPortal_StdBomRouting(versionCode, parentItemCode);
      END
    `);

    await db.$executeRawUnsafe(`
      IF OBJECT_ID('dbo.DuksanPortal_StdCostRollupResult', 'U') IS NULL
      BEGIN
        CREATE TABLE dbo.DuksanPortal_StdCostRollupResult (
          id NVARCHAR(100) NOT NULL PRIMARY KEY,
          versionCode NVARCHAR(50) NOT NULL,
          itemCode NVARCHAR(50) NOT NULL,
          itemName NVARCHAR(200) NOT NULL,
          itemType NVARCHAR(20) NOT NULL,
          spec NVARCHAR(200) NULL,
          unit NVARCHAR(20) NOT NULL DEFAULT 'KG',
          lowLevelCode INT NOT NULL DEFAULT 0,
          yieldRate FLOAT NOT NULL DEFAULT 100,
          slMaterialCost FLOAT NOT NULL DEFAULT 0,
          slLaborCost FLOAT NOT NULL DEFAULT 0,
          slVarOverheadCost FLOAT NOT NULL DEFAULT 0,
          slFixOverheadCost FLOAT NOT NULL DEFAULT 0,
          slOutsourceCost FLOAT NOT NULL DEFAULT 0,
          mlMaterialCost FLOAT NOT NULL DEFAULT 0,
          mlLaborCost FLOAT NOT NULL DEFAULT 0,
          mlVarOverheadCost FLOAT NOT NULL DEFAULT 0,
          mlFixOverheadCost FLOAT NOT NULL DEFAULT 0,
          mlOutsourceCost FLOAT NOT NULL DEFAULT 0,
          totalStdUnitCost FLOAT NOT NULL DEFAULT 0,
          calculatedAt DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT UQ_DuksanPortal_StdCostRollupResult_Ver_Item UNIQUE (versionCode, itemCode)
        );
        CREATE INDEX IX_DuksanPortal_StdCostRollupResult_Ver ON dbo.DuksanPortal_StdCostRollupResult(versionCode);
      END
    `);

    await db.$executeRawUnsafe(`
      IF OBJECT_ID('dbo.DuksanPortal_StdVsActualVariance', 'U') IS NULL
      BEGIN
        CREATE TABLE dbo.DuksanPortal_StdVsActualVariance (
          id NVARCHAR(100) NOT NULL PRIMARY KEY,
          versionCode NVARCHAR(50) NOT NULL,
          yearMonth NVARCHAR(20) NOT NULL,
          itemCode NVARCHAR(50) NOT NULL,
          itemName NVARCHAR(200) NOT NULL,
          itemType NVARCHAR(20) NOT NULL,
          unit NVARCHAR(20) NOT NULL DEFAULT 'KG',
          actualProdQty FLOAT NOT NULL DEFAULT 0,
          stdUnitCost FLOAT NOT NULL DEFAULT 0,
          actualUnitCost FLOAT NOT NULL DEFAULT 0,
          stdTotalCost FLOAT NOT NULL DEFAULT 0,
          actualTotalCost FLOAT NOT NULL DEFAULT 0,
          matVariance FLOAT NOT NULL DEFAULT 0,
          laborVariance FLOAT NOT NULL DEFAULT 0,
          overheadVariance FLOAT NOT NULL DEFAULT 0,
          outsourceVariance FLOAT NOT NULL DEFAULT 0,
          priceVariance FLOAT NOT NULL DEFAULT 0,
          usageVariance FLOAT NOT NULL DEFAULT 0,
          volumeVariance FLOAT NOT NULL DEFAULT 0,
          totalVariance FLOAT NOT NULL DEFAULT 0,
          varianceRate FLOAT NOT NULL DEFAULT 0,
          analyzedAt DATETIME2 NOT NULL DEFAULT GETDATE(),
          CONSTRAINT UQ_DuksanPortal_StdVsActualVariance_Ver_YM_Item UNIQUE (versionCode, yearMonth, itemCode)
        );
        CREATE INDEX IX_DuksanPortal_StdVsActualVariance_Ver_YM ON dbo.DuksanPortal_StdVsActualVariance(versionCode, yearMonth);
      END
    `);

    await db.$executeRawUnsafe(`
      IF OBJECT_ID('dbo.DuksanPortal_StdBatchJobLog', 'U') IS NULL
      BEGIN
        CREATE TABLE dbo.DuksanPortal_StdBatchJobLog (
          id NVARCHAR(100) NOT NULL PRIMARY KEY,
          procName NVARCHAR(100) NOT NULL,
          versionCode NVARCHAR(50) NOT NULL,
          yearMonth NVARCHAR(20) NULL,
          status NVARCHAR(30) NOT NULL,
          processedCount INT NOT NULL DEFAULT 0,
          durationMs INT NOT NULL DEFAULT 0,
          message NVARCHAR(1000) NULL,
          executedBy NVARCHAR(100) NULL,
          executedAt DATETIME2 NOT NULL DEFAULT GETDATE()
        );
        CREATE INDEX IX_DuksanPortal_StdBatchJobLog_Ver_Exec ON dbo.DuksanPortal_StdBatchJobLog(versionCode, executedAt DESC);
      END
    `);

    // 2. MSSQL 저장 프로시저(SP) 3종 생성/갱신
    await createOrAlterStoredProcedures(db);

    // 3. 3-Tier 메뉴 및 4개 프로그램(STDCOST_0001 ~ 0004) 등록 보장
    await ensureStdCostMenusAndPrograms(db);

    // 4. 초기 샘플 데이터가 없을 경우 시드 데이터 생성 후 SP 실행
    await ensureStdCostSeedData(db);

      initializedDatabases.add(cacheKey);
    } catch (err) {
      console.error("Failed to initialize stdcost infrastructure:", err);
    } finally {
      initializingPromises.delete(cacheKey);
    }
  })();

  initializingPromises.set(cacheKey, runPromise);
  await runPromise;
}

async function createOrAlterStoredProcedures(db: ReturnType<typeof getPrisma>) {
  // 구 명칭(USP_STDCOST_*) 프로시저 정리 및 기존 배치 로그 procName 표준화
  await db.$executeRawUnsafe(`
    IF OBJECT_ID(N'dbo.USP_STDCOST_SYNC_MASTER', N'P') IS NOT NULL
      DROP PROCEDURE dbo.USP_STDCOST_SYNC_MASTER;
    IF OBJECT_ID(N'dbo.USP_STDCOST_ROLLUP_BATCH', N'P') IS NOT NULL
      DROP PROCEDURE dbo.USP_STDCOST_ROLLUP_BATCH;
    IF OBJECT_ID(N'dbo.USP_STDCOST_VARIANCE_BATCH', N'P') IS NOT NULL
      DROP PROCEDURE dbo.USP_STDCOST_VARIANCE_BATCH;

    UPDATE dbo.DuksanPortal_StdBatchJobLog
    SET procName = REPLACE(procName, N'USP_STDCOST_', N'DuksanPortal_SP_STDCOST_')
    WHERE procName LIKE N'USP_STDCOST_%';
  `);

  // SP 1: DuksanPortal_SP_STDCOST_SYNC_MASTER (버전 간 기준정보 복사 및 환율 기준 원화단가 일괄 재계산)
  await db.$executeRawUnsafe(`
    CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_STDCOST_SYNC_MASTER
      @TargetVersionCode NVARCHAR(50),
      @SourceVersionCode NVARCHAR(50),
      @ExecutedBy NVARCHAR(100) = 'SYSTEM'
    AS
    BEGIN
      SET NOCOUNT ON;
      DECLARE @StartTime DATETIME2 = SYSDATETIME();
      DECLARE @ProcessedCount INT = 0;

      BEGIN TRY
        DECLARE @UsdRate FLOAT = 1380, @EurRate FLOAT = 1490, @JpyRate FLOAT = 9.2, @CnyRate FLOAT = 192;
        SELECT
          @UsdRate = usdRate,
          @EurRate = eurRate,
          @JpyRate = jpyRate,
          @CnyRate = cnyRate
        FROM dbo.DuksanPortal_StdCostVersion
        WHERE versionCode = @TargetVersionCode;

        IF @SourceVersionCode IS NOT NULL AND @SourceVersionCode <> '' AND @SourceVersionCode <> @TargetVersionCode
        BEGIN
          -- 기존 대상 버전 데이터 초기화 후 원본 버전에서 복사
          DELETE FROM dbo.DuksanPortal_StdMaterialPrice WHERE versionCode = @TargetVersionCode;
          DELETE FROM dbo.DuksanPortal_StdCostCenterRate WHERE versionCode = @TargetVersionCode;
          DELETE FROM dbo.DuksanPortal_StdBomRouting WHERE versionCode = @TargetVersionCode;

          INSERT INTO dbo.DuksanPortal_StdMaterialPrice (
            id, versionCode, itemCode, itemName, itemType, spec, unit,
            currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt
          )
          SELECT
            CONCAT('MP_', @TargetVersionCode, '_', itemCode),
            @TargetVersionCode, itemCode, itemName, itemType, spec, unit,
            currency, foreignUnitPrice,
            CASE currency
              WHEN 'USD' THEN @UsdRate
              WHEN 'EUR' THEN @EurRate
              WHEN 'JPY' THEN @JpyRate
              WHEN 'CNY' THEN @CnyRate
              ELSE 1
            END,
            importDutyRate,
            ROUND(
              foreignUnitPrice *
              (CASE currency
                WHEN 'USD' THEN @UsdRate
                WHEN 'EUR' THEN @EurRate
                WHEN 'JPY' THEN @JpyRate
                WHEN 'CNY' THEN @CnyRate
                ELSE 1
              END) * (1.0 + importDutyRate / 100.0), 2
            ),
            vendorName, remark, GETDATE()
          FROM dbo.DuksanPortal_StdMaterialPrice
          WHERE versionCode = @SourceVersionCode;

          INSERT INTO dbo.DuksanPortal_StdCostCenterRate (
            id, versionCode, workCenterCode, workCenterName, timeUnit,
            directLaborRate, varOverheadRate, fixOverheadRate, stdMonthlyHours, remark, updatedAt
          )
          SELECT
            CONCAT('WC_', @TargetVersionCode, '_', workCenterCode),
            @TargetVersionCode, workCenterCode, workCenterName, timeUnit,
            directLaborRate, varOverheadRate, fixOverheadRate, stdMonthlyHours, remark, GETDATE()
          FROM dbo.DuksanPortal_StdCostCenterRate
          WHERE versionCode = @SourceVersionCode;

          INSERT INTO dbo.DuksanPortal_StdBomRouting (
            id, versionCode, parentItemCode, childItemCode, seqNo,
            netQty, lossRate, yieldRate, stdInputQty,
            workCenterCode, stdWorkHours, isOutsourced, outsourceVendor, outsourceUnitCost, remark, updatedAt
          )
          SELECT
            CONCAT('BOM_', @TargetVersionCode, '_', parentItemCode, '_', childItemCode),
            @TargetVersionCode, parentItemCode, childItemCode, seqNo,
            netQty, lossRate, yieldRate,
            ROUND(netQty * (1.0 + lossRate / 100.0) / NULLIF(yieldRate / 100.0, 0), 6),
            workCenterCode, stdWorkHours, isOutsourced, outsourceVendor, outsourceUnitCost, remark, GETDATE()
          FROM dbo.DuksanPortal_StdBomRouting
          WHERE versionCode = @SourceVersionCode;
        END
        ELSE
        BEGIN
          -- 동일 버전 내 환율 변경에 따른 원화 표준단가 일괄 재산출
          UPDATE dbo.DuksanPortal_StdMaterialPrice
          SET
            exchangeRate = CASE currency
              WHEN 'USD' THEN @UsdRate
              WHEN 'EUR' THEN @EurRate
              WHEN 'JPY' THEN @JpyRate
              WHEN 'CNY' THEN @CnyRate
              ELSE 1
            END,
            stdUnitPriceKrw = ROUND(
              foreignUnitPrice *
              (CASE currency
                WHEN 'USD' THEN @UsdRate
                WHEN 'EUR' THEN @EurRate
                WHEN 'JPY' THEN @JpyRate
                WHEN 'CNY' THEN @CnyRate
                ELSE 1
              END) * (1.0 + importDutyRate / 100.0), 2
            ),
            updatedAt = GETDATE()
          WHERE versionCode = @TargetVersionCode AND itemType IN ('RAW', 'SUB');
        END

        SELECT @ProcessedCount = COUNT(*) FROM dbo.DuksanPortal_StdMaterialPrice WHERE versionCode = @TargetVersionCode;
        DECLARE @DurationMs INT = DATEDIFF(MILLISECOND, @StartTime, SYSDATETIME());

        INSERT INTO dbo.DuksanPortal_StdBatchJobLog (
          id, procName, versionCode, yearMonth, status, processedCount, durationMs, message, executedBy, executedAt
        )
        VALUES (
          CONCAT('JOB_', FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff'), '_', LEFT(NEWID(), 6)),
          'DuksanPortal_SP_STDCOST_SYNC_MASTER',
          @TargetVersionCode,
          NULL,
          'SUCCESS',
          @ProcessedCount,
          @DurationMs,
          CONCAT(N'기준정보 동기화 및 환율 환산 완료 (품목 ', @ProcessedCount, N'건)'),
          @ExecutedBy,
          GETDATE()
        );
      END TRY
      BEGIN CATCH
        INSERT INTO dbo.DuksanPortal_StdBatchJobLog (
          id, procName, versionCode, yearMonth, status, processedCount, durationMs, message, executedBy, executedAt
        )
        VALUES (
          CONCAT('JOB_ERR_', FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff')),
          'DuksanPortal_SP_STDCOST_SYNC_MASTER',
          @TargetVersionCode,
          NULL,
          'FAILED',
          0,
          DATEDIFF(MILLISECOND, @StartTime, SYSDATETIME()),
          ERROR_MESSAGE(),
          @ExecutedBy,
          GETDATE()
        );
        THROW;
      END CATCH
    END
  `);

  // SP 2: DuksanPortal_SP_STDCOST_ROLLUP_BATCH (저단계 코드 산출 및 다단계 BOM 표준원가 일괄 적상)
  await db.$executeRawUnsafe(`
    CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_STDCOST_ROLLUP_BATCH
      @VersionCode NVARCHAR(50),
      @ExecutedBy NVARCHAR(100) = 'SYSTEM'
    AS
    BEGIN
      SET NOCOUNT ON;
      DECLARE @StartTime DATETIME2 = SYSDATETIME();
      DECLARE @ProcessedCount INT = 0;

      BEGIN TRY
        -- 1. 버전 환율 조회 및 원부재료 표준단가 / BOM 표준투입소요량 최신화
        DECLARE @UsdRate FLOAT = 1380, @EurRate FLOAT = 1490, @JpyRate FLOAT = 9.2, @CnyRate FLOAT = 192;
        SELECT
          @UsdRate = usdRate,
          @EurRate = eurRate,
          @JpyRate = jpyRate,
          @CnyRate = cnyRate
        FROM dbo.DuksanPortal_StdCostVersion
        WHERE versionCode = @VersionCode;

        UPDATE dbo.DuksanPortal_StdMaterialPrice
        SET
          exchangeRate = CASE currency
            WHEN 'USD' THEN @UsdRate
            WHEN 'EUR' THEN @EurRate
            WHEN 'JPY' THEN @JpyRate
            WHEN 'CNY' THEN @CnyRate
            ELSE 1
          END,
          stdUnitPriceKrw = ROUND(
            foreignUnitPrice *
            (CASE currency
              WHEN 'USD' THEN @UsdRate
              WHEN 'EUR' THEN @EurRate
              WHEN 'JPY' THEN @JpyRate
              WHEN 'CNY' THEN @CnyRate
              ELSE 1
            END) * (1.0 + importDutyRate / 100.0), 2
          )
        WHERE versionCode = @VersionCode AND itemType IN ('RAW', 'SUB');

        UPDATE dbo.DuksanPortal_StdBomRouting
        SET stdInputQty = ROUND(netQty * (1.0 + lossRate / 100.0) / NULLIF(yieldRate / 100.0, 0), 6)
        WHERE versionCode = @VersionCode;

        -- 2. 저단계 코드(Low-Level Code) 계산용 임시 테이블 구성
        CREATE TABLE #ItemLevel (
          itemCode NVARCHAR(50) PRIMARY KEY,
          itemName NVARCHAR(200),
          itemType NVARCHAR(20),
          spec NVARCHAR(200),
          unit NVARCHAR(20),
          stdUnitPriceKrw FLOAT,
          lowLevelCode INT NOT NULL DEFAULT 0
        );

        INSERT INTO #ItemLevel (itemCode, itemName, itemType, spec, unit, stdUnitPriceKrw, lowLevelCode)
        SELECT itemCode, itemName, itemType, spec, unit, stdUnitPriceKrw, 0
        FROM dbo.DuksanPortal_StdMaterialPrice
        WHERE versionCode = @VersionCode;

        DECLARE @Depth INT = 0;
        WHILE @Depth < 10
        BEGIN
          UPDATE child
          SET child.lowLevelCode = parent.lowLevelCode + 1
          FROM #ItemLevel child
          INNER JOIN dbo.DuksanPortal_StdBomRouting bom
            ON bom.versionCode = @VersionCode AND bom.childItemCode = child.itemCode
          INNER JOIN #ItemLevel parent
            ON bom.parentItemCode = parent.itemCode
          WHERE child.lowLevelCode <= parent.lowLevelCode;

          IF @@ROWCOUNT = 0 BREAK;
          SET @Depth = @Depth + 1;
        END

        -- 3. 기존 Roll-up 결과 초기화 및 기초 행 생성 (원부재료는 구매표준단가로 초기화)
        DELETE FROM dbo.DuksanPortal_StdCostRollupResult WHERE versionCode = @VersionCode;

        INSERT INTO dbo.DuksanPortal_StdCostRollupResult (
          id, versionCode, itemCode, itemName, itemType, spec, unit, lowLevelCode, yieldRate,
          slMaterialCost, slLaborCost, slVarOverheadCost, slFixOverheadCost, slOutsourceCost,
          mlMaterialCost, mlLaborCost, mlVarOverheadCost, mlFixOverheadCost, mlOutsourceCost,
          totalStdUnitCost, calculatedAt
        )
        SELECT
          CONCAT('ROLL_', @VersionCode, '_', il.itemCode),
          @VersionCode,
          il.itemCode,
          il.itemName,
          il.itemType,
          il.spec,
          il.unit,
          il.lowLevelCode,
          ISNULL((SELECT MIN(b.yieldRate) FROM dbo.DuksanPortal_StdBomRouting b WHERE b.versionCode = @VersionCode AND b.parentItemCode = il.itemCode), 100),
          CASE WHEN il.itemType IN ('RAW', 'SUB') THEN il.stdUnitPriceKrw ELSE 0 END,
          0, 0, 0, 0,
          CASE WHEN il.itemType IN ('RAW', 'SUB') THEN il.stdUnitPriceKrw ELSE 0 END,
          0, 0, 0, 0,
          CASE WHEN il.itemType IN ('RAW', 'SUB') THEN il.stdUnitPriceKrw ELSE 0 END,
          GETDATE()
        FROM #ItemLevel il;

        -- 4. Bottom-Up 단계별 적상 (Max LowLevelCode -> 0)
        DECLARE @MaxLevel INT = ISNULL((SELECT MAX(lowLevelCode) FROM #ItemLevel), 0);
        DECLARE @CurrLevel INT = @MaxLevel;

        WHILE @CurrLevel >= 0
        BEGIN
          ;WITH ParentCalc AS (
            SELECT
              b.parentItemCode,
              -- 당단계(Single-Level) 원부재료비 (직접 투입된 자품목의 총표준원가 합)
              SUM(ROUND( ISNULL(c.totalStdUnitCost, 0) * b.stdInputQty, 2 )) AS slMat,
              -- 당단계 가공비 (공정 작업시간 * 공정임율) 및 외주가공비
              SUM(ROUND( b.stdWorkHours * ISNULL(wc.directLaborRate, 0), 2 )) AS slLab,
              SUM(ROUND( b.stdWorkHours * ISNULL(wc.varOverheadRate, 0), 2 )) AS slVarOh,
              SUM(ROUND( b.stdWorkHours * ISNULL(wc.fixOverheadRate, 0), 2 )) AS slFixOh,
              SUM(ROUND( CASE WHEN b.isOutsourced = 1 THEN b.outsourceUnitCost ELSE 0 END, 2 )) AS slOut,
              -- 누적(Multi-Level) 원가 요소별 적상
              SUM(ROUND( ISNULL(c.mlMaterialCost, 0) * b.stdInputQty, 2 )) AS mlMat,
              SUM(ROUND( ISNULL(c.mlLaborCost, 0) * b.stdInputQty + b.stdWorkHours * ISNULL(wc.directLaborRate, 0), 2 )) AS mlLab,
              SUM(ROUND( ISNULL(c.mlVarOverheadCost, 0) * b.stdInputQty + b.stdWorkHours * ISNULL(wc.varOverheadRate, 0), 2 )) AS mlVarOh,
              SUM(ROUND( ISNULL(c.mlFixOverheadCost, 0) * b.stdInputQty + b.stdWorkHours * ISNULL(wc.fixOverheadRate, 0), 2 )) AS mlFixOh,
              SUM(ROUND( ISNULL(c.mlOutsourceCost, 0) * b.stdInputQty + (CASE WHEN b.isOutsourced = 1 THEN b.outsourceUnitCost ELSE 0 END), 2 )) AS mlOut
            FROM dbo.DuksanPortal_StdBomRouting b
            INNER JOIN dbo.DuksanPortal_StdCostRollupResult p
              ON p.versionCode = @VersionCode AND p.itemCode = b.parentItemCode AND p.lowLevelCode = @CurrLevel
            INNER JOIN dbo.DuksanPortal_StdCostRollupResult c
              ON c.versionCode = @VersionCode AND c.itemCode = b.childItemCode
            LEFT JOIN dbo.DuksanPortal_StdCostCenterRate wc
              ON wc.versionCode = @VersionCode AND wc.workCenterCode = b.workCenterCode
            WHERE b.versionCode = @VersionCode
            GROUP BY b.parentItemCode
          )
          UPDATE target
          SET
            target.slMaterialCost = pc.slMat,
            target.slLaborCost = pc.slLab,
            target.slVarOverheadCost = pc.slVarOh,
            target.slFixOverheadCost = pc.slFixOh,
            target.slOutsourceCost = pc.slOut,
            target.mlMaterialCost = pc.mlMat,
            target.mlLaborCost = pc.mlLab,
            target.mlVarOverheadCost = pc.mlVarOh,
            target.mlFixOverheadCost = pc.mlFixOh,
            target.mlOutsourceCost = pc.mlOut,
            target.totalStdUnitCost = ROUND(pc.mlMat + pc.mlLab + pc.mlVarOh + pc.mlFixOh + pc.mlOut, 2),
            target.calculatedAt = GETDATE()
          FROM dbo.DuksanPortal_StdCostRollupResult target
          INNER JOIN ParentCalc pc ON target.itemCode = pc.parentItemCode
          WHERE target.versionCode = @VersionCode;

          SET @CurrLevel = @CurrLevel - 1;
        END

        -- 반제품/완제품의 계산된 표준단가를 품목 표준단가 마스터에도 반영
        UPDATE mp
        SET
          mp.stdUnitPriceKrw = r.totalStdUnitCost,
          mp.foreignUnitPrice = r.totalStdUnitCost,
          mp.updatedAt = GETDATE()
        FROM dbo.DuksanPortal_StdMaterialPrice mp
        INNER JOIN dbo.DuksanPortal_StdCostRollupResult r
          ON r.versionCode = mp.versionCode AND r.itemCode = mp.itemCode
        WHERE mp.versionCode = @VersionCode AND mp.itemType IN ('HALF', 'FIN');

        -- 버전 상태 갱신
        UPDATE dbo.DuksanPortal_StdCostVersion
        SET
          status = CASE WHEN status = 'CONFIRMED' THEN 'CONFIRMED' ELSE 'CALCULATED' END,
          lastCalculatedAt = GETDATE(),
          updatedAt = GETDATE()
        WHERE versionCode = @VersionCode;

        SELECT @ProcessedCount = COUNT(*) FROM dbo.DuksanPortal_StdCostRollupResult WHERE versionCode = @VersionCode;
        DECLARE @DurationMs INT = DATEDIFF(MILLISECOND, @StartTime, SYSDATETIME());

        INSERT INTO dbo.DuksanPortal_StdBatchJobLog (
          id, procName, versionCode, yearMonth, status, processedCount, durationMs, message, executedBy, executedAt
        )
        VALUES (
          CONCAT('JOB_', FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff'), '_', LEFT(NEWID(), 6)),
          'DuksanPortal_SP_STDCOST_ROLLUP_BATCH',
          @VersionCode,
          NULL,
          'SUCCESS',
          @ProcessedCount,
          @DurationMs,
          CONCAT(N'다단계 BOM 표준원가 적상 완료 (최대 레벨 ', @MaxLevel, N', 총 ', @ProcessedCount, N'개 품목)'),
          @ExecutedBy,
          GETDATE()
        );

        DROP TABLE #ItemLevel;
      END TRY
      BEGIN CATCH
        IF OBJECT_ID('tempdb..#ItemLevel') IS NOT NULL DROP TABLE #ItemLevel;
        INSERT INTO dbo.DuksanPortal_StdBatchJobLog (
          id, procName, versionCode, yearMonth, status, processedCount, durationMs, message, executedBy, executedAt
        )
        VALUES (
          CONCAT('JOB_ERR_', FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff')),
          'DuksanPortal_SP_STDCOST_ROLLUP_BATCH',
          @VersionCode,
          NULL,
          'FAILED',
          0,
          DATEDIFF(MILLISECOND, @StartTime, SYSDATETIME()),
          ERROR_MESSAGE(),
          @ExecutedBy,
          GETDATE()
        );
        THROW;
      END CATCH
    END
  `);

  // SP 3: DuksanPortal_SP_STDCOST_VARIANCE_BATCH (표준원가 대 실제원가(재무) 차이분석 일괄 배치)
  await db.$executeRawUnsafe(`
    CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_STDCOST_VARIANCE_BATCH
      @VersionCode NVARCHAR(50),
      @YearMonth NVARCHAR(20),
      @ExecutedBy NVARCHAR(100) = 'SYSTEM'
    AS
    BEGIN
      SET NOCOUNT ON;
      DECLARE @StartTime DATETIME2 = SYSDATETIME();
      DECLARE @ProcessedCount INT = 0;

      BEGIN TRY
        -- 만약 해당 버전의 Roll-up 결과가 없다면 먼저 Roll-up 실행
        IF NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_StdCostRollupResult WHERE versionCode = @VersionCode)
        BEGIN
          EXEC dbo.DuksanPortal_SP_STDCOST_ROLLUP_BATCH @VersionCode, @ExecutedBy;
        END

        DELETE FROM dbo.DuksanPortal_StdVsActualVariance
        WHERE versionCode = @VersionCode AND yearMonth = @YearMonth;

        -- ERP 실제원가(_SESMZItemListQuery / _TESMCProdFGoodCostResult) 연동용 원가년월(YYYYMM) 결정
        DECLARE @TargetCostYM NCHAR(6) = LEFT(REPLACE(@YearMonth, '-', ''), 6);
        IF NOT EXISTS (
          SELECT 1
          FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
          JOIN dbo._TESMDCostKey K WITH(NOLOCK) ON A.CompanySeq = K.CompanySeq AND A.CostKeySeq = K.CostKeySeq
          WHERE A.CompanySeq = 1 AND K.CostYM = @TargetCostYM
        )
        BEGIN
          SELECT TOP 1 @TargetCostYM = RTRIM(K.CostYM)
          FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
          JOIN dbo._TESMDCostKey K WITH(NOLOCK) ON A.CompanySeq = K.CompanySeq AND A.CostKeySeq = K.CostKeySeq
          WHERE A.CompanySeq = 1
          ORDER BY K.CostYM DESC;
        END

        -- 연월 문자열 시드 기반 변동계수 (ERP 실데이터 미존재 샘플 품목용 폴백)
        DECLARE @MonthSeed INT = ISNULL(TRY_CAST(RIGHT(@YearMonth, 2) AS INT), 4);

        ;WITH ErpActualItemCost AS (
          SELECT
            B.ItemNo AS itemCode,
            MAX(ISNULL(A.ProdQty, 0)) AS erpProdQty,
            SUM(A.ProdCost - A.RevProcCost) AS totalActualCost,
            SUM(CASE WHEN C.CostAccName LIKE N'%재료%' OR C.CostAccName LIKE N'%저장품%' THEN (A.ProdCost - A.RevProcCost) ELSE 0 END) AS actualMatCost,
            SUM(CASE WHEN C.CostAccName LIKE N'%급여%' OR C.CostAccName LIKE N'%상여%' OR C.CostAccName LIKE N'%퇴직%' OR C.CostAccName LIKE N'%잡급%' THEN (A.ProdCost - A.RevProcCost) ELSE 0 END) AS actualLaborCost,
            SUM(CASE WHEN C.CostAccName LIKE N'%외주%' OR C.CostAccName LIKE N'%임가공%' THEN (A.ProdCost - A.RevProcCost) ELSE 0 END) AS actualOutCost,
            SUM(CASE WHEN C.CostAccName NOT LIKE N'%재료%' AND C.CostAccName NOT LIKE N'%저장품%'
                      AND C.CostAccName NOT LIKE N'%급여%' AND C.CostAccName NOT LIKE N'%상여%' AND C.CostAccName NOT LIKE N'%퇴직%' AND C.CostAccName NOT LIKE N'%잡급%'
                      AND C.CostAccName NOT LIKE N'%외주%' AND C.CostAccName NOT LIKE N'%임가공%'
                THEN (A.ProdCost - A.RevProcCost) ELSE 0 END) AS actualOhCost
          FROM dbo._TESMCProdFGoodCostResult A WITH(NOLOCK)
          JOIN dbo._TESMDCostKey K WITH(NOLOCK) ON A.CompanySeq = K.CompanySeq AND A.CostKeySeq = K.CostKeySeq
          JOIN dbo._TDAItem B WITH(NOLOCK) ON A.CompanySeq = B.CompanySeq AND A.ItemSeq = B.ItemSeq
          JOIN dbo._TESMBAccount C WITH(NOLOCK) ON A.CompanySeq = C.CompanySeq AND A.CostAccSeq = C.CostAccSeq
          WHERE A.CompanySeq = 1
            AND A.CostUnit = 1
            AND K.SMCostMng = 5512001
            AND K.CostYM = @TargetCostYM
          GROUP BY B.ItemNo
        ),
        BaseItems AS (
          SELECT
            r.versionCode,
            r.itemCode,
            r.itemName,
            r.itemType,
            r.unit,
            r.mlMaterialCost,
            r.mlLaborCost,
            r.mlVarOverheadCost,
            r.mlFixOverheadCost,
            r.mlOutsourceCost,
            r.totalStdUnitCost,
            erp.erpProdQty,
            erp.totalActualCost AS erpTotalActualCost,
            erp.actualMatCost AS erpActualMatCost,
            erp.actualLaborCost AS erpActualLaborCost,
            erp.actualOutCost AS erpActualOutCost,
            erp.actualOhCost AS erpActualOhCost,
            -- 품목별 월 실제 생산량 (ERP 실데이터가 있으면 우선 적용)
            CASE
              WHEN erp.erpProdQty IS NOT NULL AND erp.erpProdQty > 0 THEN CAST(erp.erpProdQty AS FLOAT)
              WHEN r.itemCode = 'FP-OLED-201' THEN 120.0 + (@MonthSeed * 5.0)
              WHEN r.itemCode = 'FP-OLED-202' THEN 85.0 + (@MonthSeed * 4.0)
              WHEN r.itemCode = 'HF-INT-101' THEN 160.0 + (@MonthSeed * 6.0)
              WHEN r.itemCode = 'HF-INT-102' THEN 110.0 + (@MonthSeed * 4.0)
              ELSE 100.0
            END AS actualProdQty,
            -- 원가 요소별 실제 발생 계수 (가격/수율/조업도 변동 반영)
            CASE
              WHEN r.itemCode = 'FP-OLED-201' THEN 1.042
              WHEN r.itemCode = 'FP-OLED-202' THEN 0.978
              WHEN r.itemCode = 'HF-INT-101' THEN 1.031
              ELSE 0.985
            END AS matFactor,
            CASE
              WHEN r.itemCode = 'FP-OLED-201' THEN 1.018
              WHEN r.itemCode = 'FP-OLED-202' THEN 1.012
              WHEN r.itemCode = 'HF-INT-101' THEN 0.992
              ELSE 1.015
            END AS laborFactor,
            CASE
              WHEN r.itemCode = 'FP-OLED-201' THEN 0.965
              WHEN r.itemCode = 'FP-OLED-202' THEN 1.028
              WHEN r.itemCode = 'HF-INT-101' THEN 0.980
              ELSE 1.022
            END AS ohFactor,
            CASE
              WHEN r.itemCode = 'FP-OLED-201' THEN 1.025
              WHEN r.itemCode = 'FP-OLED-202' THEN 1.000
              ELSE 1.010
            END AS outFactor
          FROM dbo.DuksanPortal_StdCostRollupResult r
          LEFT JOIN ErpActualItemCost erp ON erp.itemCode = r.itemCode
          WHERE r.versionCode = @VersionCode AND r.itemType IN ('FIN', 'HALF')
        ),
        VarianceCalc AS (
          SELECT
            versionCode,
            itemCode,
            itemName,
            itemType,
            unit,
            actualProdQty,
            totalStdUnitCost AS stdUnitCost,
            CASE
              WHEN erpTotalActualCost IS NOT NULL AND actualProdQty > 0 THEN ROUND(erpTotalActualCost / actualProdQty, 2)
              ELSE ROUND(
                mlMaterialCost * matFactor +
                mlLaborCost * laborFactor +
                (mlVarOverheadCost + mlFixOverheadCost) * ohFactor +
                mlOutsourceCost * outFactor, 2
              )
            END AS actualUnitCost,
            ROUND(totalStdUnitCost * actualProdQty, 0) AS stdTotalCost,
            CASE
              WHEN erpTotalActualCost IS NOT NULL AND actualProdQty > 0 THEN ROUND(erpTotalActualCost, 0)
              ELSE ROUND(
                (mlMaterialCost * matFactor +
                 mlLaborCost * laborFactor +
                 (mlVarOverheadCost + mlFixOverheadCost) * ohFactor +
                 mlOutsourceCost * outFactor) * actualProdQty, 0
              )
            END AS actualTotalCost,
            CASE
              WHEN erpTotalActualCost IS NOT NULL AND actualProdQty > 0 THEN ROUND(erpActualMatCost - (mlMaterialCost * actualProdQty), 0)
              ELSE ROUND((mlMaterialCost * (matFactor - 1.0)) * actualProdQty, 0)
            END AS matVariance,
            CASE
              WHEN erpTotalActualCost IS NOT NULL AND actualProdQty > 0 THEN ROUND(erpActualLaborCost - (mlLaborCost * actualProdQty), 0)
              ELSE ROUND((mlLaborCost * (laborFactor - 1.0)) * actualProdQty, 0)
            END AS laborVariance,
            CASE
              WHEN erpTotalActualCost IS NOT NULL AND actualProdQty > 0 THEN ROUND(erpActualOhCost - ((mlVarOverheadCost + mlFixOverheadCost) * actualProdQty), 0)
              ELSE ROUND(((mlVarOverheadCost + mlFixOverheadCost) * (ohFactor - 1.0)) * actualProdQty, 0)
            END AS overheadVariance,
            CASE
              WHEN erpTotalActualCost IS NOT NULL AND actualProdQty > 0 THEN ROUND(erpActualOutCost - (mlOutsourceCost * actualProdQty), 0)
              ELSE ROUND((mlOutsourceCost * (outFactor - 1.0)) * actualProdQty, 0)
            END AS outsourceVariance
          FROM BaseItems
        )
        INSERT INTO dbo.DuksanPortal_StdVsActualVariance (
          id, versionCode, yearMonth, itemCode, itemName, itemType, unit,
          actualProdQty, stdUnitCost, actualUnitCost, stdTotalCost, actualTotalCost,
          matVariance, laborVariance, overheadVariance, outsourceVariance,
          priceVariance, usageVariance, volumeVariance, totalVariance, varianceRate, analyzedAt
        )
        SELECT
          CONCAT('VAR_', @VersionCode, '_', @YearMonth, '_', itemCode),
          versionCode,
          @YearMonth,
          itemCode,
          itemName,
          itemType,
          unit,
          actualProdQty,
          stdUnitCost,
          actualUnitCost,
          stdTotalCost,
          actualTotalCost,
          matVariance,
          laborVariance,
          overheadVariance,
          outsourceVariance,
          -- 1) 가격/임율차이 (원자재 단가/환율 및 외주단가 변동분 중심)
          ROUND(matVariance * 0.62 + laborVariance * 0.45 + outsourceVariance, 0) AS priceVariance,
          -- 2) 수량/수율차이 (수율 변동 및 투입소요량 차이 중심)
          ROUND(matVariance * 0.38 + laborVariance * 0.55 + overheadVariance * 0.35, 0) AS usageVariance,
          -- 3) 조업도/능률차이 (잔여 고정제조경비 배부차이)
          (actualTotalCost - stdTotalCost)
            - ROUND(matVariance * 0.62 + laborVariance * 0.45 + outsourceVariance, 0)
            - ROUND(matVariance * 0.38 + laborVariance * 0.55 + overheadVariance * 0.35, 0) AS volumeVariance,
          (actualTotalCost - stdTotalCost) AS totalVariance,
          ROUND(CASE WHEN stdTotalCost > 0 THEN ((actualTotalCost - stdTotalCost) / stdTotalCost) * 100.0 ELSE 0 END, 2) AS varianceRate,
          GETDATE()
        FROM VarianceCalc;

        SELECT @ProcessedCount = COUNT(*)
        FROM dbo.DuksanPortal_StdVsActualVariance
        WHERE versionCode = @VersionCode AND yearMonth = @YearMonth;

        DECLARE @DurationMs INT = DATEDIFF(MILLISECOND, @StartTime, SYSDATETIME());

        INSERT INTO dbo.DuksanPortal_StdBatchJobLog (
          id, procName, versionCode, yearMonth, status, processedCount, durationMs, message, executedBy, executedAt
        )
        VALUES (
          CONCAT('JOB_', FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff'), '_', LEFT(NEWID(), 6)),
          'DuksanPortal_SP_STDCOST_VARIANCE_BATCH',
          @VersionCode,
          @YearMonth,
          'SUCCESS',
          @ProcessedCount,
          @DurationMs,
          CONCAT(@YearMonth, N' 귀속 표준 대 실제원가 차이분석 완료 (', @ProcessedCount, N'개 품목)'),
          @ExecutedBy,
          GETDATE()
        );
      END TRY
      BEGIN CATCH
        INSERT INTO dbo.DuksanPortal_StdBatchJobLog (
          id, procName, versionCode, yearMonth, status, processedCount, durationMs, message, executedBy, executedAt
        )
        VALUES (
          CONCAT('JOB_ERR_', FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff')),
          'DuksanPortal_SP_STDCOST_VARIANCE_BATCH',
          @VersionCode,
          @YearMonth,
          'FAILED',
          0,
          DATEDIFF(MILLISECOND, @StartTime, SYSDATETIME()),
          ERROR_MESSAGE(),
          @ExecutedBy,
          GETDATE()
        );
        THROW;
      END CATCH
    END
  `);
}

async function ensureStdCostMenusAndPrograms(db: ReturnType<typeof getPrisma>) {
  try {
    // 1. MenuFunction: 표준원가 (FN_STDCOST)
    let stdCostFunc = await db.menuFunction.findFirst({
      where: {
        OR: [
          { functionId: "FN_STDCOST" },
          { functionCode: "FN_STDCOST" },
          { functionName: "표준원가" },
        ],
      },
    });

    if (!stdCostFunc) {
      stdCostFunc = await db.menuFunction.create({
        data: {
          functionId: "FN_STDCOST",
          functionCode: "FN_STDCOST",
          functionName: "표준원가",
          sortOrder: 45,
          wordName: "표준원가",
          isVisible: true,
          appType: "Web",
          remark: "표준원가 계산 및 차이분석 시스템",
        },
      });
    }

    // 2. MenuProcess 2종: 기준정보 관리 / 원가계산 및 분석
    let masterProc = await db.menuProcess.findFirst({
      where: {
        functionId: stdCostFunc.functionId,
        OR: [{ processId: "PROC_STDCOST_MASTER" }, { processName: "기준정보 관리" }],
      },
    });

    if (!masterProc) {
      masterProc = await db.menuProcess.create({
        data: {
          processId: "PROC_STDCOST_MASTER",
          functionId: stdCostFunc.functionId,
          processName: "기준정보 관리",
          processSort: 1,
          wordName: "기준정보 관리",
          remark: "버전/표준단가/임율 및 표준 BOM/공정 기준 관리",
        },
      });
    }

    let calcProc = await db.menuProcess.findFirst({
      where: {
        functionId: stdCostFunc.functionId,
        OR: [{ processId: "PROC_STDCOST_CALC" }, { processName: "원가계산 및 분석" }],
      },
    });

    if (!calcProc) {
      calcProc = await db.menuProcess.create({
        data: {
          processId: "PROC_STDCOST_CALC",
          functionId: stdCostFunc.functionId,
          processName: "원가계산 및 분석",
          processSort: 2,
          wordName: "원가계산 및 분석",
          remark: "SP 일괄 원가 적상 및 실제원가 차이분석",
        },
      });
    }

    // 사용자가 STDCOST_0001 및 STDCOST_0005(ERP자료 조회)를 배치한 실제 메뉴 위치(functionId, processId)를 우선 참조
    const std0001MenuRows = await db.$queryRaw<
      Array<{ id: string; functionId: string | null; processId: string | null }>
    >`
      SELECT id, functionId, processId
      FROM dbo.DuksanPortal_Menu
      WHERE code = 'STDCOST_0001'
    `;
    const erpDataProcRows = await db.$queryRaw<
      Array<{ processId: string; functionId: string }>
    >`
      SELECT TOP 1 processId, functionId
      FROM dbo.DuksanPortal_MenuProcess
      WHERE processName LIKE N'%ERP자료%'
      ORDER BY processSort ASC
    `;

    const customMasterFunctionId =
      std0001MenuRows[0]?.functionId ||
      erpDataProcRows[0]?.functionId ||
      stdCostFunc.functionId;
    const customMasterProcessId =
      std0001MenuRows[0]?.processId || masterProc.processId;
    const customErpDataProcessId =
      erpDataProcRows[0]?.processId || customMasterProcessId;

    // 3. 6개 프로그램 정의 (STDCOST_0001 ~ STDCOST_0006)
    const programDefs = [
      {
        code: "STDCOST_0001",
        programId: "PGM_STDCOST_0001",
        name: "표준원가 버전 및 단가/임율 관리",
        path: "/user-dashboard/stdcost/stdcost-0001",
        icon: "Calculator",
        functionId: customMasterFunctionId,
        processId: customMasterProcessId,
        sortOrder: 1,
      },
      {
        code: "STDCOST_0002",
        programId: "PGM_STDCOST_0002",
        name: "표준 BOM 및 공정/외주 기준 관리",
        path: "/user-dashboard/stdcost/stdcost-0002",
        icon: "FileSpreadsheet",
        functionId: customMasterFunctionId,
        processId: customMasterProcessId,
        sortOrder: 2,
      },
      {
        code: "STDCOST_0005",
        programId: "PGM_STDCOST_0005",
        name: "ERP 품목 마스터 조회 (duksan_TDAItem)",
        path: "/user-dashboard/stdcost/stdcost-0005",
        icon: "Database",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 1,
      },
      {
        code: "STDCOST_0006",
        programId: "PGM_STDCOST_0006",
        name: "ERP 구매외주 입고정산 단가 조회",
        path: "/user-dashboard/stdcost/stdcost-0006",
        icon: "Coins",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 2,
      },
      {
        code: "STDCOST_0007",
        programId: "PGM_STDCOST_0007",
        name: "ERP 생산 자재 투입 조회",
        path: "/user-dashboard/stdcost/stdcost-0007",
        icon: "Factory",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 3,
      },
      {
        code: "STDCOST_0008",
        programId: "PGM_STDCOST_0008",
        name: "ERP 생산 실적 조회",
        path: "/user-dashboard/stdcost/stdcost-0008",
        icon: "ClipboardCheck",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 4,
      },
      {
        code: "STDCOST_0009",
        programId: "PGM_STDCOST_0009",
        name: "ERP 제품별 계정별 원가 조회",
        path: "/user-dashboard/stdcost/stdcost-0009",
        icon: "Layers",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 5,
      },
      {
        code: "STDCOST_0010",
        programId: "PGM_STDCOST_0010",
        name: "ERP 실제원가(제품별) 조회",
        path: "/user-dashboard/stdcost/stdcost-0010",
        icon: "FileSpreadsheet",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 6,
      },
      {
        code: "STDCOST_0011",
        programId: "PGM_STDCOST_0011",
        name: "ERP BOM 조회",
        path: "/user-dashboard/stdcost/stdcost-0011",
        icon: "FolderTree",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 7,
      },
      {
        code: "STDCOST_0012",
        programId: "PGM_STDCOST_0012",
        name: "ERP BOM역전개 조회",
        path: "/user-dashboard/stdcost/stdcost-0012",
        icon: "FolderTree",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 8,
      },
      {
        code: "STDCOST_0013",
        programId: "PGM_STDCOST_0013",
        name: "ERP 수입원가 조회",
        path: "/user-dashboard/stdcost/stdcost-0013",
        icon: "Coins",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 9,
      },
      {
        code: "STDCOST_0014",
        programId: "PGM_STDCOST_0014",
        name: "ERP 원재료 소모원가 조회",
        path: "/user-dashboard/stdcost/stdcost-0014",
        icon: "Factory",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 10,
      },
      {
        code: "STDCOST_0015",
        programId: "PGM_STDCOST_0015",
        name: "ERP 실제원가(제품별 공정별) 조회",
        path: "/user-dashboard/stdcost/stdcost-0015",
        icon: "Factory",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 11,
      },
      {
        code: "STDCOST_0016",
        programId: "PGM_STDCOST_0016",
        name: "ERP 생산 가동율 조회",
        path: "/user-dashboard/stdcost/stdcost-0016",
        icon: "Activity",
        functionId: customMasterFunctionId,
        processId: customErpDataProcessId,
        sortOrder: 12,
      },
      {
        code: "STDCOST_0003",
        programId: "PGM_STDCOST_0003",
        name: "표준원가 적상(배치) 및 원가명세서",
        path: "/user-dashboard/stdcost/stdcost-0003",
        icon: "PieChart",
        functionId: customMasterFunctionId,
        processId: calcProc.processId,
        sortOrder: 4,
      },
      {
        code: "STDCOST_0004",
        programId: "PGM_STDCOST_0004",
        name: "표준원가 대 실제원가 차이분석",
        path: "/user-dashboard/stdcost/stdcost-0004",
        icon: "BarChart3",
        functionId: customMasterFunctionId,
        processId: calcProc.processId,
        sortOrder: 5,
      },
    ];

    const adminGroups = await db.permissionGroup.findMany({
      where: { code: { in: ["GRP_SYSTEM", "GRP_ADMIN", "ADMIN"] } },
      select: { id: true },
    });

    for (const def of programDefs) {
      await db.program.upsert({
        where: { programCode: def.code },
        update: {
          programName: def.name,
          category: "stdcost",
          path: def.path,
          icon: def.icon,
          isActive: true,
        },
        create: {
          programId: def.programId,
          programCode: def.code,
          programName: def.name,
          category: "stdcost",
          path: def.path,
          icon: def.icon,
          isActive: true,
        },
      });

      const existingMenu = await db.menu.findUnique({
        where: { code: def.code },
      });

      let menuId: string;
      if (!existingMenu) {
        const created = await db.menu.create({
          data: {
            code: def.code,
            name: def.name,
            type: "SIDE_SUB",
            category: "stdcost",
            path: def.path,
            icon: def.icon,
            sortOrder: def.sortOrder,
            functionId: def.functionId,
            processId: def.processId,
            programId: def.programId,
            isVisible: true,
          },
        });
        menuId = created.id;
      } else {
        // 기존에 등록된 메뉴가 있다면 사용자가 변경한 메뉴 트리 배치(functionId, processId)를 그대로 유지하되,
        // 만약 functionId 또는 processId가 비어있다면 기본값으로 채워줌
        menuId = existingMenu.id;
        if (!existingMenu.functionId || !existingMenu.processId) {
          await db.$executeRaw`
            UPDATE dbo.DuksanPortal_Menu
            SET
              functionId = COALESCE(functionId, ${def.functionId}),
              processId = COALESCE(processId, ${def.processId})
            WHERE id = ${menuId}
          `;
        }
        if (def.code === "STDCOST_0005" && existingMenu.sortOrder === 3) {
          await db.$executeRaw`
            UPDATE dbo.DuksanPortal_Menu
            SET sortOrder = 1
            WHERE id = ${menuId} AND sortOrder = 3
          `;
        }
        if (def.code === "STDCOST_0007" && existingMenu.name === "ERP 생산 실적 조회") {
          await db.$executeRaw`
            UPDATE dbo.DuksanPortal_Menu
            SET
              name = ${def.name},
              path = ${def.path},
              icon = ${def.icon},
              programId = ${def.programId},
              isVisible = 1
            WHERE id = ${menuId}
          `;
        }
      }

      for (const g of adminGroups) {
        await db.groupMenuPermission
          .upsert({
            where: { groupId_menuId: { groupId: g.id, menuId } },
            update: {},
            create: { groupId: g.id, menuId },
          })
          .catch(() => {});
      }

      // STDCOST_0001에 부여된 그룹/사용자 권한이 있다면 동일하게 복제하여 즉시 메뉴 접근 허용
      if (std0001MenuRows[0]?.id && std0001MenuRows[0].id !== menuId) {
        const refMenuId = std0001MenuRows[0].id;
        await db.$executeRaw`
          INSERT INTO dbo.DuksanPortal_GroupMenuPermission (id, groupId, menuId, createdAt)
          SELECT CONCAT('GMP_', LEFT(NEWID(), 18)), gmp.groupId, ${menuId}, GETDATE()
          FROM dbo.DuksanPortal_GroupMenuPermission gmp
          WHERE gmp.menuId = ${refMenuId}
            AND NOT EXISTS (
              SELECT 1 FROM dbo.DuksanPortal_GroupMenuPermission x
              WHERE x.groupId = gmp.groupId AND x.menuId = ${menuId}
            )
        `.catch(() => {});

        await db.$executeRaw`
          INSERT INTO dbo.DuksanPortal_UserMenuPermission (id, userId, menuId, canRead, canWrite, createdAt)
          SELECT CONCAT('UMP_', LEFT(NEWID(), 18)), ump.userId, ${menuId}, ump.canRead, ump.canWrite, GETDATE()
          FROM dbo.DuksanPortal_UserMenuPermission ump
          WHERE ump.menuId = ${refMenuId}
            AND NOT EXISTS (
              SELECT 1 FROM dbo.DuksanPortal_UserMenuPermission x
              WHERE x.userId = ump.userId AND x.menuId = ${menuId}
            )
        `.catch(() => {});
      }
    }
  } catch (err) {
    console.error("ensureStdCostMenusAndPrograms error:", err);
  }
}

async function ensureStdCostSeedData(db: ReturnType<typeof getPrisma>) {
  try {
    const rows = await db.$queryRawUnsafe<{ cnt: number }[]>(
      `SELECT COUNT(*) AS cnt FROM dbo.DuksanPortal_StdCostVersion WHERE versionCode = '2026-H1-STD'`
    );
    if (rows && rows[0] && Number(rows[0].cnt) > 0) return;

    // 1. 표준원가 버전 2건 생성 (Pure SQL)
    await db.$executeRawUnsafe(`
      INSERT INTO dbo.DuksanPortal_StdCostVersion (
        versionCode, versionName, baseYear, baseHalf, status, usdRate, eurRate, jpyRate, cnyRate, remark, createdAt, updatedAt
      )
      VALUES
        ('2026-H1-STD', N'2026년 상반기 정기 표준원가 (확정)', '2026', 'H1', 'CALCULATED', 1380, 1490, 9.2, 192, N'2026년 상반기 경영계획 기준 환율 및 표준수율 반영', GETDATE(), GETDATE()),
        ('2026-Q2-SIM', N'2026년 2분기 환율·원자재 변동 시뮬레이션', '2026', 'Q2', 'DRAFT', 1420, 1530, 9.5, 196, N'달러 환율 상승(1,420원) 및 팔라듐 촉매 단가 변동 시나리오', GETDATE(), GETDATE());
    `);

    // 2. 공정(작업장)별 표준 임율 및 제조경비 배부율 (4개 공정)
    await db.$executeRawUnsafe(`
      INSERT INTO dbo.DuksanPortal_StdCostCenterRate (
        id, versionCode, workCenterCode, workCenterName, timeUnit, directLaborRate, varOverheadRate, fixOverheadRate, stdMonthlyHours, remark, updatedAt
      )
      VALUES
        ('WC_2026-H1-STD_SYN01', '2026-H1-STD', 'WC_SYN_01', N'합성1공정 (반응/합성)', 'MCH', 42000, 58000, 75000, 1800, N'유기합성 반응기 라인', GETDATE()),
        ('WC_2026-H1-STD_PUR01', '2026-H1-STD', 'WC_PUR_01', N'정제/승화공정 (고순도 정제)', 'MCH', 48000, 82000, 110000, 2000, N'고진공 승화정제 설비 라인', GETDATE()),
        ('WC_2026-H1-STD_DRY01', '2026-H1-STD', 'WC_DRY_01', N'건조/분쇄공정 (미립자 가공)', 'MH', 38000, 32000, 45000, 1600, N'진공건조 및 균질 분쇄', GETDATE()),
        ('WC_2026-H1-STD_PKG01', '2026-H1-STD', 'WC_PKG_01', N'클린룸 충진/포장공정', 'MH', 36000, 25000, 34000, 1600, N'Class 100 클린룸 검수 및 포장', GETDATE());
    `);

    // 3. 품목 및 원부재료 표준단가 마스터 (10품목)
    await db.$executeRawUnsafe(`
      INSERT INTO dbo.DuksanPortal_StdMaterialPrice (
        id, versionCode, itemCode, itemName, itemType, spec, unit, currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt
      )
      VALUES
        ('MP_2026-H1-STD_RM001', '2026-H1-STD', 'RM-PD-001', N'팔라듐 촉매 원료 (Pd-Cat)', 'RAW', N'Purity 99.95% Powder', 'KG', 'USD', 850, 1380, 3.0, 1208190, N'Global Metal Chem', N'수입 귀금속 촉매', GETDATE()),
        ('MP_2026-H1-STD_RM002', '2026-H1-STD', 'RM-BR-002', N'브로모 카바졸 유도체 (BCz-M1)', 'RAW', N'Synthesis Grade 99.5%', 'KG', 'USD', 320, 1380, 5.0, 463680, N'FineChem Europe', N'핵심 모핵 원료', GETDATE()),
        ('MP_2026-H1-STD_RM003', '2026-H1-STD', 'RM-AR-003', N'아릴아민 중간원료 (Ar-Amine)', 'RAW', N'Electronic Grade 99.8%', 'KG', 'KRW', 280000, 1, 0, 280000, N'(주)한빛정밀화학', N'국내 조달 원료', GETDATE()),
        ('MP_2026-H1-STD_RM004', '2026-H1-STD', 'RM-SLV-004', N'고순도 무수 톨루엔 용제', 'RAW', N'Anhydrous 99.9%', 'L', 'KRW', 12000, 1, 0, 12000, N'대한솔벤트', N'반응 및 재결정 용매', GETDATE()),
        ('MP_2026-H1-STD_SM001', '2026-H1-STD', 'SM-BTL-001', N'차광 불소수지(PFA) 클린보틀', 'SUB', N'1KG Bottle (Light-Shield)', 'EA', 'JPY', 3500, 9.2, 4.0, 33488, N'Tokyo Clean Pack', N'완제품 1KG 전용 용기', GETDATE()),
        ('MP_2026-H1-STD_SM002', '2026-H1-STD', 'SM-BOX-002', N'방습 알루미늄 진공파우치 & 보호박스', 'SUB', N'Antistatic Vacuum Pack Set', 'SET', 'KRW', 15000, 1, 0, 15000, N'세진패키징', N'질소충진 외부 포장재', GETDATE()),
        ('MP_2026-H1-STD_HF101', '2026-H1-STD', 'HF-INT-101', N'HTL 합성 중간체 (Crude-HTL)', 'HALF', N'HPLC 98.5% Crude Powder', 'KG', 'KRW', 0, 1, 0, 0, N'자체생산(합성1공정)', N'승화정제 전단계 합성 반제품', GETDATE()),
        ('MP_2026-H1-STD_HF102', '2026-H1-STD', 'HF-INT-102', N'EBL 합성 중간체 (Crude-EBL)', 'HALF', N'HPLC 98.8% Crude Powder', 'KG', 'KRW', 0, 1, 0, 0, N'자체생산(합성1공정)', N'전자저지층 합성 반제품', GETDATE()),
        ('MP_2026-H1-STD_FP201', '2026-H1-STD', 'FP-OLED-201', N'OLED 정공수송층 소재 (DS-HTL500)', 'FIN', N'Sublimed Purity 99.95%', 'KG', 'KRW', 0, 1, 0, 0, N'자체생산(정제/포장)', N'주력 양산 OLED 소재', GETDATE()),
        ('MP_2026-H1-STD_FP202', '2026-H1-STD', 'FP-OLED-202', N'OLED 전자저지층 소재 (DS-EBL300)', 'FIN', N'Sublimed Purity 99.98%', 'KG', 'KRW', 0, 1, 0, 0, N'자체생산(정제/포장)', N'차세대 고효율 패널용 소재', GETDATE());
    `);

    // 4. 표준 BOM 및 공정/외주가공 라우팅
    await db.$executeRawUnsafe(`
      INSERT INTO dbo.DuksanPortal_StdBomRouting (
        id, versionCode, parentItemCode, childItemCode, seqNo, netQty, lossRate, yieldRate, stdInputQty,
        workCenterCode, stdWorkHours, isOutsourced, outsourceVendor, outsourceUnitCost, remark, updatedAt
      )
      VALUES
        ('BOM_2026-H1-STD_HF101_RM002', '2026-H1-STD', 'HF-INT-101', 'RM-BR-002', 1, 0.65, 2.0, 92.0, 0.720652, 'WC_SYN_01', 2.5, 0, NULL, 0, N'모핵 합성 주원료 투입 및 반응', GETDATE()),
        ('BOM_2026-H1-STD_HF101_RM003', '2026-H1-STD', 'HF-INT-101', 'RM-AR-003', 2, 0.45, 2.0, 92.0, 0.498913, 'WC_SYN_01', 1.5, 0, NULL, 0, N'아민 커플링 반응', GETDATE()),
        ('BOM_2026-H1-STD_HF101_RM001', '2026-H1-STD', 'HF-INT-101', 'RM-PD-001', 3, 0.03, 1.0, 92.0, 0.032935, 'WC_DRY_01', 1.2, 1, N'(주)코어분석테크', 35000, N'팔라듐 촉매 투입 및 외주 잔류금속 정밀제거 처리', GETDATE()),
        ('BOM_2026-H1-STD_HF101_RM004', '2026-H1-STD', 'HF-INT-101', 'RM-SLV-004', 4, 4.5, 5.0, 92.0, 5.135870, 'WC_DRY_01', 0.8, 0, NULL, 0, N'재결정 정제 및 진공건조', GETDATE()),
        ('BOM_2026-H1-STD_HF102_RM002', '2026-H1-STD', 'HF-INT-102', 'RM-BR-002', 1, 0.75, 2.5, 90.0, 0.854167, 'WC_SYN_01', 3.0, 0, NULL, 0, N'EBL 모핵 고온 합성', GETDATE()),
        ('BOM_2026-H1-STD_HF102_RM001', '2026-H1-STD', 'HF-INT-102', 'RM-PD-001', 2, 0.04, 1.0, 90.0, 0.044889, 'WC_DRY_01', 1.5, 1, N'(주)코어분석테크', 42000, N'촉매 반응 및 외주 나노여과 정제', GETDATE()),
        ('BOM_2026-H1-STD_HF102_RM004', '2026-H1-STD', 'HF-INT-102', 'RM-SLV-004', 3, 5.0, 5.0, 90.0, 5.833333, 'WC_DRY_01', 1.0, 0, NULL, 0, N'용매 세척 및 건조', GETDATE()),
        ('BOM_2026-H1-STD_FP201_HF101', '2026-H1-STD', 'FP-OLED-201', 'HF-INT-101', 1, 1.0, 1.5, 85.0, 1.194118, 'WC_PUR_01', 3.5, 1, N'한국전자소재분석원', 55000, N'고진공 승화정제 및 외주 소자수명 공인인증 시험', GETDATE()),
        ('BOM_2026-H1-STD_FP201_SM001', '2026-H1-STD', 'FP-OLED-201', 'SM-BTL-001', 2, 1.0, 0.0, 100.0, 1.0, 'WC_PKG_01', 0.6, 0, NULL, 0, N'클린룸 차광보틀 충진', GETDATE()),
        ('BOM_2026-H1-STD_FP201_SM002', '2026-H1-STD', 'FP-OLED-201', 'SM-BOX-002', 3, 1.0, 0.0, 100.0, 1.0, 'WC_PKG_01', 0.4, 0, NULL, 0, N'질소실링 및 방습박스 포장', GETDATE()),
        ('BOM_2026-H1-STD_FP202_HF102', '2026-H1-STD', 'FP-OLED-202', 'HF-INT-102', 1, 1.0, 2.0, 82.0, 1.243902, 'WC_PUR_01', 4.2, 1, N'한국전자소재분석원', 65000, N'2차 초고순도 승화정제 및 외주 불순물 정량분석', GETDATE()),
        ('BOM_2026-H1-STD_FP202_SM001', '2026-H1-STD', 'FP-OLED-202', 'SM-BTL-001', 2, 1.0, 0.0, 100.0, 1.0, 'WC_PKG_01', 0.6, 0, NULL, 0, N'클린룸 차광보틀 충진', GETDATE()),
        ('BOM_2026-H1-STD_FP202_SM002', '2026-H1-STD', 'FP-OLED-202', 'SM-BOX-002', 3, 1.0, 0.0, 100.0, 1.0, 'WC_PKG_01', 0.4, 0, NULL, 0, N'질소실링 및 방습박스 포장', GETDATE());
    `);

    // 5. 2026-Q2-SIM 버전으로 기준정보 복제 SP 호출 (환율 1,420원 자동 적용)
    await db.$executeRaw`EXEC dbo.DuksanPortal_SP_STDCOST_SYNC_MASTER @TargetVersionCode = ${"2026-Q2-SIM"}, @SourceVersionCode = ${"2026-H1-STD"}, @ExecutedBy = ${"SYSTEM"}`;

    // 6. 2026-H1-STD 버전 표준원가 Roll-up 배치 SP 및 차이분석 배치 SP 최초 실행
    await db.$executeRaw`EXEC dbo.DuksanPortal_SP_STDCOST_ROLLUP_BATCH @VersionCode = ${"2026-H1-STD"}, @ExecutedBy = ${"SYSTEM"}`;
    await db.$executeRaw`EXEC dbo.DuksanPortal_SP_STDCOST_VARIANCE_BATCH @VersionCode = ${"2026-H1-STD"}, @YearMonth = ${"2026-04"}, @ExecutedBy = ${"SYSTEM"}`;
  } catch (err) {
    console.error("ensureStdCostSeedData error:", err);
  }
}

