/****** Object: Table [dbo].[DuksanPortal_AuditEvent] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_AuditEvent', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_AuditEvent (
        [id]         NVARCHAR(30)   NOT NULL,
        [action]     NVARCHAR(100)  NOT NULL,
        [actorEmail] NVARCHAR(200)  NOT NULL,
        [target]     NVARCHAR(200)  NOT NULL,
        [createdAt]  DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_AuditEvent_createdAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_AuditEvent PRIMARY KEY CLUSTERED ([id] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_AuditEvent_actorEmail 
        ON dbo.DuksanPortal_AuditEvent ([actorEmail] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_AuditEvent_createdAt 
        ON dbo.DuksanPortal_AuditEvent ([createdAt] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_AuditEvent 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanPortal_AuditEvent 테이블이 이미 존재합니다.';
END
GO
