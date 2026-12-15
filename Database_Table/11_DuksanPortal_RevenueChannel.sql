/****** Object: Table [dbo].[DuksanPortal_RevenueChannel] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_RevenueChannel', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_RevenueChannel (
        [id]             NVARCHAR(30)   NOT NULL,
        [channel]        NVARCHAR(100)  NOT NULL,
        [orders]         INT            NOT NULL,
        [conversionRate] DECIMAL(5, 2)  NOT NULL,
        [revenueKrw]     BIGINT         NOT NULL,
        [status]         NVARCHAR(50)   NOT NULL CONSTRAINT DF_DuksanPortal_RevenueChannel_status DEFAULT (N'정상'),
        [createdAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_RevenueChannel_createdAt DEFAULT (SYSUTCDATETIME()),
        [updatedAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_RevenueChannel_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_RevenueChannel PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_RevenueChannel_channel UNIQUE NONCLUSTERED ([channel] ASC)
    );

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_RevenueChannel 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanPortal_RevenueChannel 테이블이 이미 존재합니다.';
END
GO
