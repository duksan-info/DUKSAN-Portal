/****** Object: Table [dbo].[DuksanPortal_StdCostRollupResult]
      업무 모듈 : stdcost (표준원가 관리)
      Prisma    : prisma/stdcost/stdcost.prisma (model StdCostRollupResult)
      연동 화면 : STDCOST_0001~0004, 0006, 0009, 0010, 0015 (다단계 BOM 표준원가 적상 명세 결과)
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdCostRollupResult', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdCostRollupResult (
        [id]                NVARCHAR(100)  NOT NULL,
        [versionCode]       NVARCHAR(50)   NOT NULL,
        [itemCode]          NVARCHAR(50)   NOT NULL,
        [itemName]          NVARCHAR(200)  NOT NULL,
        [itemType]          NVARCHAR(20)   NOT NULL, -- RAW, SUB, HALF, FIN
        [spec]              NVARCHAR(200)  NULL,
        [unit]             NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_unit DEFAULT (N'KG'),
        [lowLevelCode]      INT            NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_lowLevelCode DEFAULT (0),
        [yieldRate]         FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_yieldRate DEFAULT (100),
        [slMaterialCost]    FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_slMaterialCost DEFAULT (0),
        [slLaborCost]       FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_slLaborCost DEFAULT (0),
        [slVarOverheadCost] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_slVarOverheadCost DEFAULT (0),
        [slFixOverheadCost] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_slFixOverheadCost DEFAULT (0),
        [slOutsourceCost]   FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_slOutsourceCost DEFAULT (0),
        [mlMaterialCost]    FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_mlMaterialCost DEFAULT (0),
        [mlLaborCost]       FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_mlLaborCost DEFAULT (0),
        [mlVarOverheadCost] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_mlVarOverheadCost DEFAULT (0),
        [mlFixOverheadCost] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_mlFixOverheadCost DEFAULT (0),
        [mlOutsourceCost]   FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_mlOutsourceCost DEFAULT (0),
        [totalStdUnitCost]  FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_totalStdUnitCost DEFAULT (0),
        [calculatedAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_StdCostRollupResult_calculatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_StdCostRollupResult PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_StdCostRollupResult_Ver_Item UNIQUE ([versionCode], [itemCode])
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdCostRollupResult_Ver
        ON dbo.DuksanPortal_StdCostRollupResult ([versionCode] ASC);
END
GO

