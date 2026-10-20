/****** Object: Table [dbo].[DuksanBI_GroupMenuPermission] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanBI_GroupMenuPermission', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanBI_GroupMenuPermission (
        [id]      NVARCHAR(30)  NOT NULL,
        [groupId] NVARCHAR(30)  NOT NULL,
        [menuId]  NVARCHAR(30)  NOT NULL,
        CONSTRAINT PK_DuksanBI_GroupMenuPermission PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanBI_GroupMenuPermission UNIQUE NONCLUSTERED ([groupId] ASC, [menuId] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanBI_GroupMenuPermission_groupId 
        ON dbo.DuksanBI_GroupMenuPermission ([groupId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanBI_GroupMenuPermission_menuId 
        ON dbo.DuksanBI_GroupMenuPermission ([menuId] ASC);

    IF OBJECT_ID(N'dbo.DuksanBI_PermissionGroup', N'U') IS NOT NULL
    BEGIN
        ALTER TABLE dbo.DuksanBI_GroupMenuPermission
            ADD CONSTRAINT FK_DuksanBI_GroupMenuPermission_groupId 
            FOREIGN KEY ([groupId]) REFERENCES dbo.DuksanBI_PermissionGroup([id]) ON DELETE CASCADE;
    END

    IF OBJECT_ID(N'dbo.DuksanBI_Menu', N'U') IS NOT NULL
    BEGIN
        ALTER TABLE dbo.DuksanBI_GroupMenuPermission
            ADD CONSTRAINT FK_DuksanBI_GroupMenuPermission_menuId 
            FOREIGN KEY ([menuId]) REFERENCES dbo.DuksanBI_Menu([id]) ON DELETE CASCADE;
    END

    PRINT N'[CREATE TABLE] dbo.DuksanBI_GroupMenuPermission 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanBI_GroupMenuPermission 테이블이 이미 존재합니다.';
END
GO
