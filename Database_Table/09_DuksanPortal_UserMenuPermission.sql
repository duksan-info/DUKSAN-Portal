/****** Object: Table [dbo].[DuksanPortal_UserMenuPermission] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_UserMenuPermission', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_UserMenuPermission (
        [id]     NVARCHAR(30)   NOT NULL,
        [userId] NVARCHAR(100)  NOT NULL,
        [menuId] NVARCHAR(30)   NOT NULL,
        CONSTRAINT PK_DuksanPortal_UserMenuPermission PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_UserMenuPermission UNIQUE NONCLUSTERED ([userId] ASC, [menuId] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_UserMenuPermission_userId 
        ON dbo.DuksanPortal_UserMenuPermission ([userId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_UserMenuPermission_menuId 
        ON dbo.DuksanPortal_UserMenuPermission ([menuId] ASC);

    IF OBJECT_ID(N'dbo.DuksanPortal_Menu', N'U') IS NOT NULL
    BEGIN
        ALTER TABLE dbo.DuksanPortal_UserMenuPermission
            ADD CONSTRAINT FK_DuksanPortal_UserMenuPermission_menuId 
            FOREIGN KEY ([menuId]) REFERENCES dbo.DuksanPortal_Menu([id]) ON DELETE CASCADE;
    END

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_UserMenuPermission 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanPortal_UserMenuPermission 테이블이 이미 존재합니다.';
END
GO
