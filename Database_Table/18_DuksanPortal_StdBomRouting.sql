/****** Object: Table [dbo].[DuksanPortal_StdBomRouting]
      업무 모듈 : stdcost (표준원가 관리)
      Prisma    : prisma/stdcost/stdcost.prisma (model StdBomRouting)
      연동 화면 : STDCOST_0002, 0003, 0007, 0008, 0011, 0012, 0016 (표준 BOM 및 공정/외주 라우팅)
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdBomRouting', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdBomRouting (
        [id]                NVARCHAR(100)  NOT NULL,
        [versionCode]       NVARCHAR(50)   NOT NULL,
        [parentItemCode]    NVARCHAR(50)   NOT NULL,
        [childItemCode]     NVARCHAR(50)   NOT NULL,
        [seqNo]             INT            NOT NULL CONSTRAINT DF_DuksanPortal_StdBomRouting_seqNo DEFAULT (1),
        [netQty]            FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdBomRouting_netQty DEFAULT (1),
        [lossRate]          FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdBomRouting_lossRate DEFAULT (0),
        [yieldRate]         FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdBomRouting_yieldRate DEFAULT (100),
        [stdInputQty]       FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdBomRouting_stdInputQty DEFAULT (1),
        [workCenterCode]    NVARCHAR(50)   NULL,
        [stdWorkHours]      FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdBomRouting_stdWorkHours DEFAULT (0),
        [isOutsourced]      BIT            NOT NULL CONSTRAINT DF_DuksanPortal_StdBomRouting_isOutsourced DEFAULT (0),
        [outsourceVendor]   NVARCHAR(200)  NULL,
        [outsourceUnitCost] FLOAT          NOT NULL CONSTRAINT DF_DuksanPortal_StdBomRouting_outsourceUnitCost DEFAULT (0),
        [remark]            NVARCHAR(500)  NULL,
        [updatedAt]         DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_StdBomRouting_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_StdBomRouting PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_StdBomRouting_Ver_Parent_Child UNIQUE ([versionCode], [parentItemCode], [childItemCode])
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdBomRouting_Ver_Parent
        ON dbo.DuksanPortal_StdBomRouting ([versionCode] ASC, [parentItemCode] ASC);
END
GO

