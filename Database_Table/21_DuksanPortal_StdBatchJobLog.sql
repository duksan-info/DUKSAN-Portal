/****** Object: Table [dbo].[DuksanPortal_StdBatchJobLog]
      업무 모듈 : stdcost (표준원가 관리)
      Prisma    : prisma/stdcost/stdcost.prisma (model StdBatchJobLog)
      연동 화면 : STDCOST_0001, 0003, 0004 (표준원가 배치 SP 실행 이력 및 소요시간 로그)
******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdBatchJobLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdBatchJobLog (
        [id]             NVARCHAR(100)  NOT NULL,
        [procName]       NVARCHAR(100)  NOT NULL, -- DuksanPortal_SP_STDCOST_SYNC_MASTER | DuksanPortal_SP_STDCOST_ROLLUP_BATCH | DuksanPortal_SP_STDCOST_VARIANCE_BATCH
        [versionCode]    NVARCHAR(50)   NOT NULL,
        [yearMonth]      NVARCHAR(20)   NULL,
        [status]         NVARCHAR(30)   NOT NULL, -- SUCCESS | FAILED
        [processedCount] INT            NOT NULL CONSTRAINT DF_DuksanPortal_StdBatchJobLog_processedCount DEFAULT (0),
        [durationMs]     INT            NOT NULL CONSTRAINT DF_DuksanPortal_StdBatchJobLog_durationMs DEFAULT (0),
        [message]        NVARCHAR(1000) NULL,
        [executedBy]     NVARCHAR(100)  NULL,
        [executedAt]     DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_StdBatchJobLog_executedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_StdBatchJobLog PRIMARY KEY CLUSTERED ([id] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdBatchJobLog_Ver_Exec
        ON dbo.DuksanPortal_StdBatchJobLog ([versionCode] ASC, [executedAt] DESC);
END
GO

