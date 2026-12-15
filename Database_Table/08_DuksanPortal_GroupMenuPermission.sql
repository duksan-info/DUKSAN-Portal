/****** Object: Table [dbo].[DuksanPortal_GroupMenuPermission] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_GroupMenuPermission', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_GroupMenuPermission (
        [id]      NVARCHAR(30)  NOT NULL,
        [groupId] NVARCHAR(30)  NOT NULL,
        [menuId]  NVARCHAR(30)  NOT NULL,
        CONSTRAINT PK_DuksanPortal_GroupMenuPermission PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_GroupMenuPermission UNIQUE NONCLUSTERED ([groupId] ASC, [menuId] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_GroupMenuPermission_groupId 
        ON dbo.DuksanPortal_GroupMenuPermission ([groupId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_GroupMenuPermission_menuId 
        ON dbo.DuksanPortal_GroupMenuPermission ([menuId] ASC);

    IF OBJECT_ID(N'dbo.DuksanPortal_PermissionGroup', N'U') IS NOT NULL
    BEGIN
        ALTER TABLE dbo.DuksanPortal_GroupMenuPermission
            ADD CONSTRAINT FK_DuksanPortal_GroupMenuPermission_groupId 
            FOREIGN KEY ([groupId]) REFERENCES dbo.DuksanPortal_PermissionGroup([id]) ON DELETE CASCADE;
    END

    IF OBJECT_ID(N'dbo.DuksanPortal_Menu', N'U') IS NOT NULL
    BEGIN
        ALTER TABLE dbo.DuksanPortal_GroupMenuPermission
            ADD CONSTRAINT FK_DuksanPortal_GroupMenuPermission_menuId 
            FOREIGN KEY ([menuId]) REFERENCES dbo.DuksanPortal_Menu([id]) ON DELETE CASCADE;
    END

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_GroupMenuPermission 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanPortal_GroupMenuPermission 테이블이 이미 존재합니다.';
END
GO
