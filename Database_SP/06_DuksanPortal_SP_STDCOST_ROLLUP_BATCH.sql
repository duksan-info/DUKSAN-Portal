/****** Object: StoredProcedure [dbo].[DuksanPortal_SP_STDCOST_ROLLUP_BATCH]
      업무 모듈 : stdcost (다단계 BOM 표준원가 일괄 적상)
      호출 액션 : src/app/actions/stdcost/stdcost-0002, 0003, 0011~0016, stdcost-setup.ts
      주요 기능 : 저단계 코드(Low-Level Code) 계산 후 원부재료 -> 반제품 -> 완제품 Bottom-Up 다단계 원가 적상
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.USP_STDCOST_ROLLUP_BATCH', N'P') IS NOT NULL
    DROP PROCEDURE dbo.USP_STDCOST_ROLLUP_BATCH;
GO

CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_STDCOST_ROLLUP_BATCH
    @VersionCode NVARCHAR(50),
    @ExecutedBy  NVARCHAR(100) = N'SYSTEM'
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
        WHERE versionCode = @VersionCode;

        UPDATE dbo.DuksanPortal_StdMaterialPrice
        SET
            exchangeRate = CASE currency
                WHEN N'USD' THEN @UsdRate
                WHEN N'EUR' THEN @EurRate
                WHEN N'JPY' THEN @JpyRate
                WHEN N'CNY' THEN @CnyRate
                ELSE 1
            END,
            stdUnitPriceKrw = ROUND(
                foreignUnitPrice *
                (CASE currency
                    WHEN N'USD' THEN @UsdRate
                    WHEN N'EUR' THEN @EurRate
                    WHEN N'JPY' THEN @JpyRate
                    WHEN N'CNY' THEN @CnyRate
                    ELSE 1
                END) * (1.0 + importDutyRate / 100.0), 2
            )
        WHERE versionCode = @VersionCode AND itemType IN (N'RAW', N'SUB');

        UPDATE dbo.DuksanPortal_StdBomRouting
        SET stdInputQty = ROUND(netQty * (1.0 + lossRate / 100.0) / NULLIF(yieldRate / 100.0, 0), 6)
        WHERE versionCode = @VersionCode;

        CREATE TABLE #ItemLevel (
            itemCode        NVARCHAR(50) PRIMARY KEY,
            itemName        NVARCHAR(200),
            itemType        NVARCHAR(20),
            spec            NVARCHAR(200),
            unit            NVARCHAR(20),
            stdUnitPriceKrw FLOAT,
            lowLevelCode    INT NOT NULL DEFAULT 0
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

        DELETE FROM dbo.DuksanPortal_StdCostRollupResult WHERE versionCode = @VersionCode;

        INSERT INTO dbo.DuksanPortal_StdCostRollupResult (
            id, versionCode, itemCode, itemName, itemType, spec, unit, lowLevelCode, yieldRate,
            slMaterialCost, slLaborCost, slVarOverheadCost, slFixOverheadCost, slOutsourceCost,
            mlMaterialCost, mlLaborCost, mlVarOverheadCost, mlFixOverheadCost, mlOutsourceCost,
            totalStdUnitCost, calculatedAt
        )
        SELECT
            CONCAT(N'ROLL_', @VersionCode, N'_', il.itemCode),
            @VersionCode,
            il.itemCode,
            il.itemName,
            il.itemType,
            il.spec,
            il.unit,
            il.lowLevelCode,
            ISNULL((SELECT MIN(b.yieldRate) FROM dbo.DuksanPortal_StdBomRouting b WHERE b.versionCode = @VersionCode AND b.parentItemCode = il.itemCode), 100),
            CASE WHEN il.itemType IN (N'RAW', N'SUB') THEN il.stdUnitPriceKrw ELSE 0 END,
            0, 0, 0, 0,
            CASE WHEN il.itemType IN (N'RAW', N'SUB') THEN il.stdUnitPriceKrw ELSE 0 END,
            0, 0, 0, 0,
            CASE WHEN il.itemType IN (N'RAW', N'SUB') THEN il.stdUnitPriceKrw ELSE 0 END,
            GETDATE()
        FROM #ItemLevel il;

        DECLARE @MaxLevel INT = ISNULL((SELECT MAX(lowLevelCode) FROM #ItemLevel), 0);
        DECLARE @CurrLevel INT = @MaxLevel;

        WHILE @CurrLevel >= 0
        BEGIN
            ;WITH ParentCalc AS (
                SELECT
                    b.parentItemCode,
                    SUM(ROUND(ISNULL(c.totalStdUnitCost, 0) * b.stdInputQty, 2)) AS slMat,
                    SUM(ROUND(b.stdWorkHours * ISNULL(wc.directLaborRate, 0), 2)) AS slLab,
                    SUM(ROUND(b.stdWorkHours * ISNULL(wc.varOverheadRate, 0), 2)) AS slVarOh,
                    SUM(ROUND(b.stdWorkHours * ISNULL(wc.fixOverheadRate, 0), 2)) AS slFixOh,
                    SUM(ROUND(CASE WHEN b.isOutsourced = 1 THEN b.outsourceUnitCost ELSE 0 END, 2)) AS slOut,
                    SUM(ROUND(ISNULL(c.mlMaterialCost, 0) * b.stdInputQty, 2)) AS mlMat,
                    SUM(ROUND(ISNULL(c.mlLaborCost, 0) * b.stdInputQty + b.stdWorkHours * ISNULL(wc.directLaborRate, 0), 2)) AS mlLab,
                    SUM(ROUND(ISNULL(c.mlVarOverheadCost, 0) * b.stdInputQty + b.stdWorkHours * ISNULL(wc.varOverheadRate, 0), 2)) AS mlVarOh,
                    SUM(ROUND(ISNULL(c.mlFixOverheadCost, 0) * b.stdInputQty + b.stdWorkHours * ISNULL(wc.fixOverheadRate, 0), 2)) AS mlFixOh,
                    SUM(ROUND(ISNULL(c.mlOutsourceCost, 0) * b.stdInputQty + (CASE WHEN b.isOutsourced = 1 THEN b.outsourceUnitCost ELSE 0 END), 2)) AS mlOut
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

        UPDATE mp
        SET
            mp.stdUnitPriceKrw = r.totalStdUnitCost,
            mp.foreignUnitPrice = r.totalStdUnitCost,
            mp.updatedAt = GETDATE()
        FROM dbo.DuksanPortal_StdMaterialPrice mp
        INNER JOIN dbo.DuksanPortal_StdCostRollupResult r
            ON r.versionCode = mp.versionCode AND r.itemCode = mp.itemCode
        WHERE mp.versionCode = @VersionCode AND mp.itemType IN (N'HALF', N'FIN');

        UPDATE dbo.DuksanPortal_StdCostVersion
        SET
            status = CASE WHEN status = N'CONFIRMED' THEN N'CONFIRMED' ELSE N'CALCULATED' END,
            lastCalculatedAt = GETDATE(),
            updatedAt = GETDATE()
        WHERE versionCode = @VersionCode;

        SELECT @ProcessedCount = COUNT(*) FROM dbo.DuksanPortal_StdCostRollupResult WHERE versionCode = @VersionCode;
        DECLARE @DurationMs INT = DATEDIFF(MILLISECOND, @StartTime, SYSDATETIME());

        INSERT INTO dbo.DuksanPortal_StdBatchJobLog (
            id, procName, versionCode, yearMonth, status, processedCount, durationMs, message, executedBy, executedAt
        )
        VALUES (
            CONCAT(N'JOB_', FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff'), N'_', LEFT(NEWID(), 6)),
            N'DuksanPortal_SP_STDCOST_ROLLUP_BATCH',
            @VersionCode,
            NULL,
            N'SUCCESS',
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
            CONCAT(N'JOB_ERR_', FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff')),
            N'DuksanPortal_SP_STDCOST_ROLLUP_BATCH',
            @VersionCode,
            NULL,
            N'FAILED',
            0,
            DATEDIFF(MILLISECOND, @StartTime, SYSDATETIME()),
            ERROR_MESSAGE(),
            @ExecutedBy,
            GETDATE()
        );
        THROW;
    END CATCH
END
GO

