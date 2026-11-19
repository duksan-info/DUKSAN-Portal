/****** Object: Table [dbo].[DuksanBI_SysCodeMinor]
      업무 모듈 : system (시스템 정의 코드 - 소분류 상세)
      Prisma    : prisma/system/syscode.prisma (model SysCodeMinor)
      연동 화면 : 시스템 정의 코드 (ADM_SYS_CODES / SYS_CODE_001)
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanBI_SysCodeMinor', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanBI_SysCodeMinor (
        [id]        NVARCHAR(100)  NOT NULL,
        [majorCode] NVARCHAR(30)   NOT NULL,
        [minorCode] NVARCHAR(50)   NOT NULL,
        [minorName] NVARCHAR(200)  NOT NULL,
        [sortOrder] INT            NOT NULL CONSTRAINT DF_SysCodeMinor_sortOrder DEFAULT (1),
        [remark]    NVARCHAR(500)  NULL,
        [dictName]  NVARCHAR(200)  NULL,
        [isActive]  BIT            NOT NULL CONSTRAINT DF_SysCodeMinor_isActive DEFAULT (1),
        [createdAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_SysCodeMinor_createdAt DEFAULT (GETDATE()),
        [updatedAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_SysCodeMinor_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanBI_SysCodeMinor PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_SysCodeMinor_Major_Minor UNIQUE ([majorCode], [minorCode]),
        CONSTRAINT FK_SysCodeMinor_Major FOREIGN KEY ([majorCode])
            REFERENCES dbo.DuksanBI_SysCodeMajor ([majorCode]) ON DELETE CASCADE
    );

    CREATE NONCLUSTERED INDEX IX_SysCodeMinor_Major_Sort
        ON dbo.DuksanBI_SysCodeMinor ([majorCode] ASC, [sortOrder] ASC);
END
GO

