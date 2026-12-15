/* ==============================================================================
   26. [덕산 글로벌 포털 유저별 서비스 접근 권한 테이블]
   - Duksan Global Portal 로그인 시 ERP 계정(UserId)별 접근 가능 서비스 제어
   - 대상 서비스: DUKSAN Portal / DUKSAN BI / Duksan WMS
   - 기본 정책:
     · admin 계정: 미등록 시에도 전체 허용
     · 일반 ERP 사용자: 미등록 시 Portal 허용(1), BI(0), WMS(0) 기본 적용
     · 테이블에 행이 등록되어 있으면 해당 행의 허용 여부(BIT)를 우선 적용
   ============================================================================== */

IF OBJECT_ID(N'dbo.DuksanPortal_GlobalServiceAccess', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_GlobalServiceAccess (
        [userId]          NVARCHAR(100)  NOT NULL,
        [canAccessPortal] BIT            NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_Portal    DEFAULT (1),
        [canAccessBi]     BIT            NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_Bi        DEFAULT (0),
        [canAccessWms]    BIT            NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_Wms       DEFAULT (0),
        [remark]          NVARCHAR(500)  NULL,
        [updatedBy]       NVARCHAR(100)  NULL,
        [createdAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_CreatedAt DEFAULT (GETDATE()),
        [updatedAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_GlobalServiceAccess_UpdatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_GlobalServiceAccess PRIMARY KEY CLUSTERED ([userId] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_GlobalServiceAccess_Flags
        ON dbo.DuksanPortal_GlobalServiceAccess ([canAccessPortal], [canAccessBi], [canAccessWms]);
END
GO

PRINT N'[TABLE] 덕산 글로벌 포털 서비스 접근 권한(DuksanPortal_GlobalServiceAccess) 테이블 확인/생성 완료';
GO
