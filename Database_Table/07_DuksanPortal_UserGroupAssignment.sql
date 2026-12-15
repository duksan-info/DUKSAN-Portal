/****** Object: Table [dbo].[DuksanPortal_UserGroupAssignment] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_UserGroupAssignment', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_UserGroupAssignment (
        [id]      NVARCHAR(30)   NOT NULL,
        [userId]  NVARCHAR(100)  NOT NULL,
        [groupId] NVARCHAR(30)   NOT NULL,
        CONSTRAINT PK_DuksanPortal_UserGroupAssignment PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_UserGroupAssignment UNIQUE NONCLUSTERED ([userId] ASC, [groupId] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_UserGroupAssignment_userId 
        ON dbo.DuksanPortal_UserGroupAssignment ([userId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_UserGroupAssignment_groupId 
        ON dbo.DuksanPortal_UserGroupAssignment ([groupId] ASC);

    IF OBJECT_ID(N'dbo.DuksanPortal_PermissionGroup', N'U') IS NOT NULL
    BEGIN
        ALTER TABLE dbo.DuksanPortal_UserGroupAssignment
            ADD CONSTRAINT FK_DuksanPortal_UserGroupAssignment_groupId 
            FOREIGN KEY ([groupId]) REFERENCES dbo.DuksanPortal_PermissionGroup([id]) ON DELETE CASCADE;
    END

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_UserGroupAssignment 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanPortal_UserGroupAssignment 테이블이 이미 존재합니다.';
END
GO
