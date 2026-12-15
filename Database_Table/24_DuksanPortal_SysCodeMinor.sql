/****** Object: Table [dbo].[DuksanPortal_SysCodeMinor]
      업무 모듈 : system (시스템 정의 코드 - 소분류 상세)
      Prisma    : prisma/system/syscode.prisma (model SysCodeMinor)
      연동 화면 : 시스템 정의 코드 (ADM_SYS_CODES / SYS_CODE_001)
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_SysCodeMinor', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_SysCodeMinor (
        [id]        NVARCHAR(100)  NOT NULL,
        [majorCode] NVARCHAR(30)   NOT NULL,
        [minorCode] NVARCHAR(50)   NOT NULL,
        [minorName] NVARCHAR(200)  NOT NULL,
        [sortOrder] INT            NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMinor_sortOrder DEFAULT (1),
        [remark]    NVARCHAR(500)  NULL,
        [dictName]  NVARCHAR(200)  NULL,
        [isActive]  BIT            NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMinor_isActive DEFAULT (1),
        [createdAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMinor_createdAt DEFAULT (GETDATE()),
        [updatedAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMinor_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_SysCodeMinor PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_SysCodeMinor_Major_Minor UNIQUE ([majorCode], [minorCode]),
        CONSTRAINT FK_DuksanPortal_SysCodeMinor_Major FOREIGN KEY ([majorCode])
            REFERENCES dbo.DuksanPortal_SysCodeMajor ([majorCode]) ON DELETE CASCADE
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_SysCodeMinor_Major_Sort
        ON dbo.DuksanPortal_SysCodeMinor ([majorCode] ASC, [sortOrder] ASC);
END
GO

