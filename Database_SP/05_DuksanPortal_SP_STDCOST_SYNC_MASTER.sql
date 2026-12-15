/****** Object: StoredProcedure [dbo].[DuksanPortal_SP_STDCOST_SYNC_MASTER]
      업무 모듈 : stdcost (표준원가 기준정보 동기화)
      호출 액션 : src/app/actions/stdcost/stdcost-0001.ts, stdcost-setup.ts
      주요 기능 : 버전 간 표준단가·공정임율·표준BOM 복제 및 기준환율 변동에 따른 원화 표준단가 일괄 재산출
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.USP_STDCOST_SYNC_MASTER', N'P') IS NOT NULL
    DROP PROCEDURE dbo.USP_STDCOST_SYNC_MASTER;
GO

CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_STDCOST_SYNC_MASTER
    @TargetVersionCode NVARCHAR(50),
    @SourceVersionCode NVARCHAR(50),
    @ExecutedBy        NVARCHAR(100) = N'SYSTEM'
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

        IF @SourceVersionCode IS NOT NULL AND @SourceVersionCode <> N'' AND @SourceVersionCode <> @TargetVersionCode
        BEGIN
            DELETE FROM dbo.DuksanPortal_StdMaterialPrice WHERE versionCode = @TargetVersionCode;
            DELETE FROM dbo.DuksanPortal_StdCostCenterRate WHERE versionCode = @TargetVersionCode;
            DELETE FROM dbo.DuksanPortal_StdBomRouting WHERE versionCode = @TargetVersionCode;

            INSERT INTO dbo.DuksanPortal_StdMaterialPrice (
                id, versionCode, itemCode, itemName, itemType, spec, unit,
                currency, foreignUnitPrice, exchangeRate, importDutyRate, stdUnitPriceKrw, vendorName, remark, updatedAt
            )
            SELECT
                CONCAT(N'MP_', @TargetVersionCode, N'_', itemCode),
                @TargetVersionCode, itemCode, itemName, itemType, spec, unit,
                currency, foreignUnitPrice,
                CASE currency
                    WHEN N'USD' THEN @UsdRate
                    WHEN N'EUR' THEN @EurRate
                    WHEN N'JPY' THEN @JpyRate
                    WHEN N'CNY' THEN @CnyRate
                    ELSE 1
                END,
                importDutyRate,
                ROUND(
                    foreignUnitPrice *
                    (CASE currency
                        WHEN N'USD' THEN @UsdRate
                        WHEN N'EUR' THEN @EurRate
                        WHEN N'JPY' THEN @JpyRate
                        WHEN N'CNY' THEN @CnyRate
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
                CONCAT(N'WC_', @TargetVersionCode, N'_', workCenterCode),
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
                CONCAT(N'BOM_', @TargetVersionCode, N'_', parentItemCode, N'_', childItemCode),
                @TargetVersionCode, parentItemCode, childItemCode, seqNo,
                netQty, lossRate, yieldRate,
                ROUND(netQty * (1.0 + lossRate / 100.0) / NULLIF(yieldRate / 100.0, 0), 6),
                workCenterCode, stdWorkHours, isOutsourced, outsourceVendor, outsourceUnitCost, remark, GETDATE()
            FROM dbo.DuksanPortal_StdBomRouting
            WHERE versionCode = @SourceVersionCode;
        END
        ELSE
        BEGIN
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
                ),
                updatedAt = GETDATE()
            WHERE versionCode = @TargetVersionCode AND itemType IN (N'RAW', N'SUB');
        END

        SELECT @ProcessedCount = COUNT(*) FROM dbo.DuksanPortal_StdMaterialPrice WHERE versionCode = @TargetVersionCode;
        DECLARE @DurationMs INT = DATEDIFF(MILLISECOND, @StartTime, SYSDATETIME());

        INSERT INTO dbo.DuksanPortal_StdBatchJobLog (
            id, procName, versionCode, yearMonth, status, processedCount, durationMs, message, executedBy, executedAt
        )
        VALUES (
            CONCAT(N'JOB_', FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff'), N'_', LEFT(NEWID(), 6)),
            N'DuksanPortal_SP_STDCOST_SYNC_MASTER',
            @TargetVersionCode,
            NULL,
            N'SUCCESS',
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
            CONCAT(N'JOB_ERR_', FORMAT(SYSDATETIME(), 'yyyyMMddHHmmssfff')),
            N'DuksanPortal_SP_STDCOST_SYNC_MASTER',
            @TargetVersionCode,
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

