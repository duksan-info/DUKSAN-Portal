/****** Object: Table [dbo].[DuksanPortal_SysCodeMajor]
      업무 모듈 : system (시스템 정의 코드 - 대분류 마스터)
      Prisma    : prisma/system/syscode.prisma (model SysCodeMajor)
      연동 화면 : 시스템 정의 코드 (ADM_SYS_CODES / SYS_CODE_001)
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_SysCodeMajor', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_SysCodeMajor (
        [majorCode] NVARCHAR(30)   NOT NULL,
        [majorName] NVARCHAR(200)  NOT NULL,
        [sortOrder] INT            NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMajor_sortOrder DEFAULT (0),
        [remark]    NVARCHAR(500)  NULL,
        [isActive]  BIT            NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMajor_isActive DEFAULT (1),
        [createdAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMajor_createdAt DEFAULT (GETDATE()),
        [updatedAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMajor_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_SysCodeMajor PRIMARY KEY CLUSTERED ([majorCode] ASC)
    );
END
GO

