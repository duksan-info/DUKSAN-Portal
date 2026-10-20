/****** Object: Table [dbo].[DuksanBI_UserMenuPermission] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanBI_UserMenuPermission', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanBI_UserMenuPermission (
        [id]     NVARCHAR(30)   NOT NULL,
        [userId] NVARCHAR(100)  NOT NULL,
        [menuId] NVARCHAR(30)   NOT NULL,
        CONSTRAINT PK_DuksanBI_UserMenuPermission PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanBI_UserMenuPermission UNIQUE NONCLUSTERED ([userId] ASC, [menuId] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanBI_UserMenuPermission_userId 
        ON dbo.DuksanBI_UserMenuPermission ([userId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanBI_UserMenuPermission_menuId 
        ON dbo.DuksanBI_UserMenuPermission ([menuId] ASC);

    IF OBJECT_ID(N'dbo.DuksanBI_Menu', N'U') IS NOT NULL
    BEGIN
        ALTER TABLE dbo.DuksanBI_UserMenuPermission
            ADD CONSTRAINT FK_DuksanBI_UserMenuPermission_menuId 
            FOREIGN KEY ([menuId]) REFERENCES dbo.DuksanBI_Menu([id]) ON DELETE CASCADE;
    END

    PRINT N'[CREATE TABLE] dbo.DuksanBI_UserMenuPermission 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanBI_UserMenuPermission 테이블이 이미 존재합니다.';
END
GO
