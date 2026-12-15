/****** Object: Table [dbo].[DuksanPortal_PermissionGroup] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_PermissionGroup', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_PermissionGroup (
        [id]          NVARCHAR(30)   NOT NULL,
        [code]        NVARCHAR(50)   NOT NULL,
        [name]        NVARCHAR(100)  NOT NULL,
        [description] NVARCHAR(500)  NULL,
        [createdAt]   DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_PermissionGroup_createdAt DEFAULT (SYSUTCDATETIME()),
        [updatedAt]   DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_PermissionGroup_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_PermissionGroup PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_PermissionGroup_code UNIQUE NONCLUSTERED ([code] ASC)
    );
    PRINT N'[CREATE TABLE] dbo.DuksanPortal_PermissionGroup 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanPortal_PermissionGroup 테이블이 이미 존재합니다.';
END
GO
