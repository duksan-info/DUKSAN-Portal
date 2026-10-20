/****** Object: Table [dbo].[DuksanBI_AuditEvent] ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanBI_AuditEvent', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanBI_AuditEvent (
        [id]         NVARCHAR(30)   NOT NULL,
        [action]     NVARCHAR(100)  NOT NULL,
        [actorEmail] NVARCHAR(200)  NOT NULL,
        [target]     NVARCHAR(200)  NOT NULL,
        [createdAt]  DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanBI_AuditEvent_createdAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanBI_AuditEvent PRIMARY KEY CLUSTERED ([id] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanBI_AuditEvent_actorEmail 
        ON dbo.DuksanBI_AuditEvent ([actorEmail] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanBI_AuditEvent_createdAt 
        ON dbo.DuksanBI_AuditEvent ([createdAt] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanBI_AuditEvent 생성 완료';
END
ELSE
BEGIN
    PRINT N'[SKIP] dbo.DuksanBI_AuditEvent 테이블이 이미 존재합니다.';
END
GO
