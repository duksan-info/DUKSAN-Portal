/****** Object: Table [dbo].[DuksanBI_UserGroupAssignment] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanBI_UserGroupAssignment', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanBI_UserGroupAssignment (
        [id]      NVARCHAR(30)   NOT NULL,
        [userId]  NVARCHAR(100)  NOT NULL,
        [groupId] NVARCHAR(30)   NOT NULL,
        CONSTRAINT PK_DuksanBI_UserGroupAssignment PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanBI_UserGroupAssignment UNIQUE NONCLUSTERED ([userId] ASC, [groupId] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanBI_UserGroupAssignment_userId 
        ON dbo.DuksanBI_UserGroupAssignment ([userId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanBI_UserGroupAssignment_groupId 
        ON dbo.DuksanBI_UserGroupAssignment ([groupId] ASC);

    IF OBJECT_ID(N'dbo.DuksanBI_PermissionGroup', N'U') IS NOT NULL
    BEGIN
        ALTER TABLE dbo.DuksanBI_UserGroupAssignment
            ADD CONSTRAINT FK_DuksanBI_UserGroupAssignment_groupId 
            FOREIGN KEY ([groupId]) REFERENCES dbo.DuksanBI_PermissionGroup([id]) ON DELETE CASCADE;
    END

    PRINT N'[CREATE TABLE] dbo.DuksanBI_UserGroupAssignment 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanBI_UserGroupAssignment 테이블이 이미 존재합니다.';
END
GO
