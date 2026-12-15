/****** Object: Table [dbo].[DuksanPortal_SystemSetting] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_SystemSetting', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_SystemSetting (
        [key]       NVARCHAR(100)  NOT NULL,
        [value]     NVARCHAR(MAX)  NOT NULL,
        [updatedAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_SystemSetting_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_SystemSetting PRIMARY KEY CLUSTERED ([key] ASC)
    );
END
GO
