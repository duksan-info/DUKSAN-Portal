/****** Object: Table [dbo].[DuksanPortal_StdCostCenterRate]
      업무 모듈 : stdcost (표준원가 관리)
      Prisma    : prisma/stdcost/stdcost.prisma (model StdCostCenterRate)
      연동 화면 : STDCOST_0001, 0002, 0003, 0007, 0008, 0016 (공정/워크센터별 표준임율 및 배부율)
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdCostCenterRate', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdCostCenterRate (
        [id]              NVARCHAR(100)  NOT NULL,
        [versionCode]     NVARCHAR(50)   NOT NULL,
        [workCenterCode]  NVARCHAR(50)   NOT NULL,
        [workCenterName]  NVARCHAR(200)  NOT NULL,
        [timeUnit]        NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanPortal_StdCostCenterRate_timeUnit DEFAULT (N'MH'), -- MH(인시), MCH(기계시)
        [directLaborRate] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostCenterRate_directLaborRate DEFAULT (0),
        [varOverheadRate] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostCenterRate_varOverheadRate DEFAULT (0),
        [fixOverheadRate] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostCenterRate_fixOverheadRate DEFAULT (0),
        [stdMonthlyHours] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostCenterRate_stdMonthlyHours DEFAULT (1600),
        [remark]          NVARCHAR(500)  NULL,
        [updatedAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_StdCostCenterRate_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_StdCostCenterRate PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_StdCostCenterRate_Ver_WC UNIQUE ([versionCode], [workCenterCode])
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdCostCenterRate_Ver
        ON dbo.DuksanPortal_StdCostCenterRate ([versionCode] ASC);
END
GO

