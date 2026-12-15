/****** Object: Table [dbo].[DuksanPortal_StdCostVersion]
      업무 모듈 : stdcost (표준원가 관리)
      Prisma    : prisma/stdcost/stdcost.prisma (model StdCostVersion)
      연동 화면 : STDCOST_0001 ~ STDCOST_0016 전 화면 공통 버전/환율 마스터
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdCostVersion', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdCostVersion (
        [versionCode]      NVARCHAR(50)   NOT NULL,
        [versionName]      NVARCHAR(200)  NOT NULL,
        [baseYear]         NVARCHAR(10)   NOT NULL,
        [baseHalf]         NVARCHAR(10)   NOT NULL CONSTRAINT DF_DuksanPortal_StdCostVersion_baseHalf DEFAULT (N'H1'),
        [status]           NVARCHAR(30)   NOT NULL CONSTRAINT DF_DuksanPortal_StdCostVersion_status DEFAULT (N'DRAFT'),
        [usdRate]          FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostVersion_usdRate DEFAULT (1380),
        [eurRate]          FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostVersion_eurRate DEFAULT (1490),
        [jpyRate]          FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostVersion_jpyRate DEFAULT (9.2),
        [cnyRate]          FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdCostVersion_cnyRate DEFAULT (192),
        [remark]           NVARCHAR(500)  NULL,
        [lastCalculatedAt] DATETIME2(7)   NULL,
        [confirmedBy]      NVARCHAR(100)  NULL,
        [confirmedAt]      DATETIME2(7)   NULL,
        [createdAt]        DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_StdCostVersion_createdAt DEFAULT (GETDATE()),
        [updatedAt]        DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_StdCostVersion_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_StdCostVersion PRIMARY KEY CLUSTERED ([versionCode] ASC)
    );
END
GO

