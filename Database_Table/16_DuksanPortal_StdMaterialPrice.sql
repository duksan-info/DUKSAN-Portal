/****** Object: Table [dbo].[DuksanPortal_StdMaterialPrice]
      업무 모듈 : stdcost (표준원가 관리)
      Prisma    : prisma/stdcost/stdcost.prisma (model StdMaterialPrice)
      연동 화면 : STDCOST_0001, 0002, 0004~0016 (원부재료/반제품/완제품 표준단가 마스터)
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdMaterialPrice', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdMaterialPrice (
        [id]               NVARCHAR(100)  NOT NULL,
        [versionCode]      NVARCHAR(50)   NOT NULL,
        [itemCode]         NVARCHAR(50)   NOT NULL,
        [itemName]         NVARCHAR(200)  NOT NULL,
        [itemType]         NVARCHAR(20)   NOT NULL, -- RAW(원재료), SUB(부재료), HALF(반제품), FIN(완제품)
        [spec]             NVARCHAR(200)  NULL,
        [unit]             NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanPortal_StdMaterialPrice_unit DEFAULT (N'KG'),
        [currency]         NVARCHAR(10)   NOT NULL CONSTRAINT DF_DuksanPortal_StdMaterialPrice_currency DEFAULT (N'KRW'),
        [foreignUnitPrice] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdMaterialPrice_foreignUnitPrice DEFAULT (0),
        [exchangeRate]     FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdMaterialPrice_exchangeRate DEFAULT (1),
        [importDutyRate]   FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdMaterialPrice_importDutyRate DEFAULT (0),
        [stdUnitPriceKrw]  FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdMaterialPrice_stdUnitPriceKrw DEFAULT (0),
        [vendorName]       NVARCHAR(200)  NULL,
        [remark]           NVARCHAR(500)  NULL,
        [updatedAt]        DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_StdMaterialPrice_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_StdMaterialPrice PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_StdMaterialPrice_Ver_Item UNIQUE ([versionCode], [itemCode])
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdMaterialPrice_Ver
        ON dbo.DuksanPortal_StdMaterialPrice ([versionCode] ASC);
END
GO

