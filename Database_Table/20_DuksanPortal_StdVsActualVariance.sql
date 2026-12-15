/****** Object: Table [dbo].[DuksanPortal_StdVsActualVariance]
      업무 모듈 : stdcost (표준원가 관리)
      Prisma    : prisma/stdcost/stdcost.prisma (model StdVsActualVariance)
      연동 화면 : STDCOST_0004, 0009, 0010 (월별 표준원가 대 ERP 실제원가 차이분석 결과)
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdVsActualVariance', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdVsActualVariance (
        [id]                NVARCHAR(100)  NOT NULL,
        [versionCode]       NVARCHAR(50)   NOT NULL,
        [yearMonth]         NVARCHAR(20)   NOT NULL,
        [itemCode]          NVARCHAR(50)   NOT NULL,
        [itemName]          NVARCHAR(200)  NOT NULL,
        [itemType]          NVARCHAR(20)   NOT NULL, -- HALF, FIN
        [unit]              NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_unit DEFAULT (N'KG'),
        [actualProdQty]     FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_actualProdQty DEFAULT (0),
        [stdUnitCost]       FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_stdUnitCost DEFAULT (0),
        [actualUnitCost]    FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_actualUnitCost DEFAULT (0),
        [stdTotalCost]      FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_stdTotalCost DEFAULT (0),
        [actualTotalCost]   FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_actualTotalCost DEFAULT (0),
        [matVariance]       FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_matVariance DEFAULT (0),
        [laborVariance]     FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_laborVariance DEFAULT (0),
        [overheadVariance]  FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_overheadVariance DEFAULT (0),
        [outsourceVariance] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_outsourceVariance DEFAULT (0),
        [priceVariance]     FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_priceVariance DEFAULT (0),
        [usageVariance]     FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_usageVariance DEFAULT (0),
        [volumeVariance]    FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_volumeVariance DEFAULT (0),
        [totalVariance]     FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_totalVariance DEFAULT (0),
        [varianceRate]      FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_varianceRate DEFAULT (0),
        [analyzedAt]        DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_StdVsActualVariance_analyzedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_StdVsActualVariance PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_StdVsActualVariance_Ver_YM_Item UNIQUE ([versionCode], [yearMonth], [itemCode])
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdVsActualVariance_Ver_YM
        ON dbo.DuksanPortal_StdVsActualVariance ([versionCode] ASC, [yearMonth] ASC);
END
GO

