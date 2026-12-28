/****** 
    DuksanPortal Enterprise Database Master Schema Script
    Target DBMS : Microsoft SQL Server 2016+ (MSSQL)
    Target DB   : DUKSAN / DuksanPortal
    Author      : DuksanPortal Architecture Team
    Date        : 2026-11-19
    Version     : 2.0.0
    Description : DuksanPortal 시스템에서 사용되는 모든 테이블(20종), 뷰(3종), 제약조건, 프로시저(7종) 연동 스키마 통합 정의서
******/

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

/* ==============================================================================
   [스키마 총괄 목차 - Schema Catalog]
   ------------------------------------------------------------------------------
   No.  객체 유형  객체명                             용도 및 설명
   ---  ---------  ---------------------------------  ----------------------------------
   01.  TABLE      dbo.DuksanPortal_SystemSetting         시스템 전역 환경설정 및 보안 정책
   02.  TABLE      dbo.DuksanPortal_MenuFunction          메뉴 대분류 기능 정의 (영업, 생산, 회계 등)
   03.  TABLE      dbo.DuksanPortal_MenuProcess           중/소분류 프로세스 계층 트리 구조
   04.  TABLE      dbo.DuksanPortal_Program               등록 가능한 웹 BI 화면 및 리포트 자산 카탈로그
   05.  TABLE      dbo.DuksanPortal_Menu                  3-Tier 연동 및 계층형 메뉴 배포 구조
   06.  TABLE      dbo.DuksanPortal_PermissionGroup      RBAC 역할 기반 권한 그룹 마스터
   07.  TABLE      dbo.DuksanPortal_UserGroupAssignment   사용자-권한 그룹 매핑 관계
   08.  TABLE      dbo.DuksanPortal_GroupMenuPermission   권한 그룹별 메뉴 인가 권한 매핑
   09.  TABLE      dbo.DuksanPortal_UserMenuPermission    사용자별 개별 직접 메뉴 권한 매핑
   10.  TABLE      dbo.DuksanPortal_AuditEvent            시스템 보안 및 데이터 변경 감사 로그
   11.  TABLE      dbo.DuksanPortal_RevenueChannel        채널별 매출 실적 및 전환율 분석 데이터
   12.  TABLE      dbo.DuksanPortal_MonthlyIncomeStatement 월별 손익계산서 (매출/원가/영업이익/순이익)
   13.  TABLE      dbo.DuksanPortal_MonthlyFinancialPosition 월별 재무상태표 (자산/부채/자본 대차대조표)
   14.  TABLE      dbo.DuksanPortal_StdCostVersion         표준원가 버전 및 기준환율 마스터
   15.  TABLE      dbo.DuksanPortal_StdMaterialPrice       원부재료/반제품/완제품 표준단가 마스터
   16.  TABLE      dbo.DuksanPortal_StdCostCenterRate      공정(워크센터)별 표준임율 및 경비배부율
   17.  TABLE      dbo.DuksanPortal_StdBomRouting          모·자품목 표준 BOM 및 공정/외주 라우팅
   18.  TABLE      dbo.DuksanPortal_StdCostRollupResult    다단계 BOM 표준원가 적상 명세 결과
   19.  TABLE      dbo.DuksanPortal_StdVsActualVariance    월별 표준원가 대 실제원가 차이분석 결과
   20.  TABLE      dbo.DuksanPortal_StdBatchJobLog         표준원가 배치 SP 실행 이력 로그
   21.  REF_TABLE  영림원 ERP 참조 테이블/뷰 23종      22_ERP_Referenced_Tables_Catalog.sql 참조
   22.  VIEW       dbo.DuksanPortal_V_ActiveMenuTree       대메뉴-하위프로그램 계층 메뉴 트리 결합 뷰
   23.  VIEW       dbo.DuksanPortal_V_UserMenuAccessible   사용자별 인가 메뉴 및 권한 취득 경로 실시간 뷰
   24.  VIEW       dbo.DuksanPortal_V_MonthlyFinancialSummary 손익+재무상태표 통합 경영분석 지표 뷰
   25.  PROCEDURE  dbo.DuksanPortal_USER                   사용자 로그인 인증 및 SHA2_512 검증 프로시저
   26.  PROCEDURE  dbo.DuksanPortal_SP_GetAccessibleMenus  사용자 인가 메뉴 목록 반환 프로시저
   27.  PROCEDURE  dbo.DuksanPortal_SP_GetMonthlyFinancialPosition 월별 재무상태표 조회 프로시저
   28.  PROCEDURE  dbo.DuksanPortal_SP_GetMonthlyIncomeStatement   월별 손익계산서 조회 프로시저
   29.  PROCEDURE  dbo.DuksanPortal_SP_STDCOST_SYNC_MASTER         표준원가 기준정보 복제 및 환율 환산 프로시저
   30.  PROCEDURE  dbo.DuksanPortal_SP_STDCOST_ROLLUP_BATCH        다단계 BOM 표준원가 일괄 적상 프로시저
   31.  PROCEDURE  dbo.DuksanPortal_SP_STDCOST_VARIANCE_BATCH      표준원가 대 실제원가 차이분석 프로시저
   ============================================================================== */

PRINT N'>>> DuksanPortal 스키마 배포를 시작합니다...';
GO


/* ==============================================================================
   1. [TABLE] DuksanPortal_SystemSetting
   - 시스템 전역 환경설정, 패스워드 정책, 세션 정책 저장
   ============================================================================== */
IF OBJECT_ID(N'dbo.DuksanPortal_SystemSetting', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_SystemSetting (
        [key]       NVARCHAR(100)  NOT NULL,
        [value]     NVARCHAR(MAX)  NOT NULL,
        [updatedAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_SystemSetting_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_SystemSetting PRIMARY KEY CLUSTERED ([key] ASC)
    );
    PRINT N'[CREATE TABLE] dbo.DuksanPortal_SystemSetting 생성 완료';
END
GO


/* ==============================================================================
   2. [TABLE] DuksanPortal_MenuFunction
   - 메뉴 대분류 기능 정의 (영업관리, 생산관리, 회계관리, 구매관리 등)
   ============================================================================== */
IF OBJECT_ID(N'dbo.DuksanPortal_MenuFunction', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_MenuFunction (
        [functionId]   NVARCHAR(30)   NOT NULL,
        [functionCode] NVARCHAR(50)   NOT NULL,
        [functionName] NVARCHAR(100)  NOT NULL,
        [sortOrder]    INT            NOT NULL CONSTRAINT DF_DuksanPortal_MenuFunction_sortOrder DEFAULT (1000),
        [wordName]     NVARCHAR(100)  NULL,
        [isVisible]    BIT            NOT NULL CONSTRAINT DF_DuksanPortal_MenuFunction_isVisible DEFAULT (1),
        [appType]      NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanPortal_MenuFunction_appType DEFAULT ('Web'),
        [remark]       NVARCHAR(500)  NULL,
        [lastUserId]   NVARCHAR(50)   NULL,
        [updatedAt]    DATETIME2      NOT NULL CONSTRAINT DF_DuksanPortal_MenuFunction_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_MenuFunction PRIMARY KEY CLUSTERED ([functionId] ASC),
        CONSTRAINT UQ_DuksanPortal_MenuFunction_code UNIQUE NONCLUSTERED ([functionCode] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MenuFunction_sortOrder 
        ON dbo.DuksanPortal_MenuFunction ([sortOrder] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_MenuFunction 생성 완료';
END
ELSE IF COL_LENGTH('dbo.DuksanPortal_MenuFunction', 'appType') IS NULL
BEGIN
    ALTER TABLE dbo.DuksanPortal_MenuFunction
        ADD [appType] NVARCHAR(20) NOT NULL CONSTRAINT DF_DuksanPortal_MenuFunction_appType DEFAULT ('Web');
    PRINT N'[ALTER TABLE] dbo.DuksanPortal_MenuFunction.appType 컬럼 추가 완료';
END
GO


/* ==============================================================================
   3. [TABLE] DuksanPortal_MenuProcess
   - 중/소분류 프로세스 계층 트리 구조 (기본정보, 영업계획, 국내영업 등)
   ============================================================================== */
IF OBJECT_ID(N'dbo.DuksanPortal_MenuProcess', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_MenuProcess (
        [processId]         NVARCHAR(30)   NOT NULL,
        [functionId]        NVARCHAR(30)   NOT NULL,
        [parentProcessId]   NVARCHAR(30)   NULL,
        [processName]       NVARCHAR(100)  NOT NULL,
        [processSort]       INT            NOT NULL CONSTRAINT DF_DuksanPortal_MenuProcess_processSort DEFAULT (1),
        [wordName]          NVARCHAR(100)  NULL,
        [defaultProgramId]  NVARCHAR(100)  NULL,
        [remark]            NVARCHAR(500)  NULL,
        CONSTRAINT PK_DuksanPortal_MenuProcess PRIMARY KEY CLUSTERED ([processId] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MenuProcess_func_parent 
        ON dbo.DuksanPortal_MenuProcess ([functionId] ASC, [parentProcessId] ASC, [processSort] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_MenuProcess 생성 완료';
END
GO


/* ==============================================================================
   4. [TABLE] DuksanPortal_Program
   - 웹 BI 화면 및 리포트 자산 카탈로그 마스터
   ============================================================================== */
IF OBJECT_ID(N'dbo.DuksanPortal_Program', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_Program (
        [programId]    NVARCHAR(100)  NOT NULL,
        [programCode]  NVARCHAR(100)  NOT NULL,
        [programName]  NVARCHAR(200)  NOT NULL,
        [category]     NVARCHAR(50)   NULL,     -- 업무 영역 ('sale', 'product', 'finance', 'system' 등)
        [path]         NVARCHAR(500)  NOT NULL, -- Next.js 라우트 경로 (/user-dashboard/...)
        [icon]         NVARCHAR(100)  NULL,
        [description]  NVARCHAR(500)  NULL,
        [isActive]     BIT            NOT NULL CONSTRAINT DF_DuksanPortal_Program_isActive DEFAULT (1),
        CONSTRAINT PK_DuksanPortal_Program PRIMARY KEY CLUSTERED ([programId] ASC),
        CONSTRAINT UQ_DuksanPortal_Program_code UNIQUE NONCLUSTERED ([programCode] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_Program_cat_name 
        ON dbo.DuksanPortal_Program ([category] ASC, [programName] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_Program 생성 완료';
END
GO


/* ==============================================================================
   5. [TABLE] DuksanPortal_Menu
   - 3-Tier DuksanPortal 아키텍처 연동 및 최종 메뉴 배치/트리 구조
   ============================================================================== */
IF OBJECT_ID(N'dbo.DuksanPortal_Menu', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_Menu (
        [id]         NVARCHAR(30)   NOT NULL,
        [code]       NVARCHAR(100)  NOT NULL,
        [name]       NVARCHAR(200)  NOT NULL,
        [type]       NVARCHAR(50)   NOT NULL, -- 'SIDE_MAIN', 'SIDE_SUB', 'TOP_MAIN', 'TOP_SUB'
        [category]   NVARCHAR(50)   NULL,     -- 업무 구분 ('sale', 'product', 'finance', 'system' 등)
        [parentId]   NVARCHAR(100)  NULL,     -- 상위 메뉴 코드
        [path]       NVARCHAR(500)  NULL,     -- 라우팅 경로
        [icon]       NVARCHAR(100)  NULL,
        [sortOrder]  INT            NOT NULL CONSTRAINT DF_DuksanPortal_Menu_sortOrder DEFAULT (0),
        -- 3-Tier DuksanPortal 매핑 컬럼
        [functionId] NVARCHAR(30)   NULL,
        [processId]  NVARCHAR(30)   NULL,
        [programId]  NVARCHAR(100)  NULL,
        [isVisible]  BIT            NOT NULL CONSTRAINT DF_DuksanPortal_Menu_isVisible DEFAULT (1),
        CONSTRAINT PK_DuksanPortal_Menu PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_Menu_code UNIQUE NONCLUSTERED ([code] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_Menu_func_proc 
        ON dbo.DuksanPortal_Menu ([functionId] ASC, [processId] ASC, [programId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_Menu_parentId 
        ON dbo.DuksanPortal_Menu ([parentId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_Menu_type_sortOrder 
        ON dbo.DuksanPortal_Menu ([type] ASC, [sortOrder] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_Menu 생성 완료';
END
GO


/* ==============================================================================
   3. [TABLE] DuksanPortal_PermissionGroup
   - 역할 기반 접근 제어 (RBAC) 권한 그룹
   ============================================================================== */
IF OBJECT_ID(N'dbo.DuksanPortal_PermissionGroup', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_PermissionGroup (
        [id]          NVARCHAR(30)   NOT NULL,
        [code]        NVARCHAR(50)   NOT NULL,
        [name]        NVARCHAR(100)  NOT NULL,
        [description] NVARCHAR(500)  NULL,
        [createdAt]   DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_PermissionGroup_createdAt DEFAULT (SYSUTCDATETIME()),
        [updatedAt]   DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_PermissionGroup_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_PermissionGroup PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_PermissionGroup_code UNIQUE NONCLUSTERED ([code] ASC)
    );
    PRINT N'[CREATE TABLE] dbo.DuksanPortal_PermissionGroup 생성 완료';
END
GO


/* ==============================================================================
   4. [TABLE] DuksanPortal_UserGroupAssignment
   - 사용자(_TCAUser)와 권한 그룹(DuksanPortal_PermissionGroup) 간 다대다 할당
   ============================================================================== */
IF OBJECT_ID(N'dbo.DuksanPortal_UserGroupAssignment', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_UserGroupAssignment (
        [id]      NVARCHAR(30)   NOT NULL,
        [userId]  NVARCHAR(100)  NOT NULL,
        [groupId] NVARCHAR(30)   NOT NULL,
        CONSTRAINT PK_DuksanPortal_UserGroupAssignment PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_UserGroupAssignment UNIQUE NONCLUSTERED ([userId] ASC, [groupId] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_UserGroupAssignment_userId 
        ON dbo.DuksanPortal_UserGroupAssignment ([userId] ASC);

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_UserGroupAssignment_groupId 
        ON dbo.DuksanPortal_UserGroupAssignment ([groupId] ASC);

    -- 외래키 (관계 제약조건)
    IF OBJECT_ID(N'dbo.DuksanPortal_PermissionGroup', N'U') IS NOT NULL
    BEGIN
        ALTER TABLE dbo.DuksanPortal_UserGroupAssignment
            ADD CONSTRAINT FK_DuksanPortal_UserGroupAssignment_groupId 
            FOREIGN KEY ([groupId]) REFERENCES dbo.DuksanPortal_PermissionGroup([id]) ON DELETE CASCADE;
    END

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_UserGroupAssignment 생성 완료';
END
GO


/* ==============================================================================
   5. [TABLE] DuksanPortal_GroupMenuPermission
   - 권한 그룹별 메뉴 접근 권한 매핑
   ============================================================================== */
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
GO


/* ==============================================================================
   6. [TABLE] DuksanPortal_UserMenuPermission
   - 특정 사용자에게 개별적으로 부여된 직접 메뉴 권한 매핑
   ============================================================================== */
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
GO


/* ==============================================================================
   7. [TABLE] DuksanPortal_AuditEvent
   - 시스템 내 관리자 작업, 권한 변경, 로그인 등 감사 추적 로그
   ============================================================================== */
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
GO


/* ==============================================================================
   8. [TABLE] DuksanPortal_RevenueChannel
   - 매출 채널별 통계 및 구매 전환율 실적 데이터
   ============================================================================== */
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
GO


/* ==============================================================================
   9. [TABLE] DuksanPortal_MonthlyIncomeStatement
   - 월별 손익계산서 재무 데이터 (매출액, 매출원가, 판관비, 영업이익, 순이익)
   ============================================================================== */
IF OBJECT_ID(N'dbo.DuksanPortal_MonthlyIncomeStatement', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_MonthlyIncomeStatement (
        [id]                   NVARCHAR(30)   NOT NULL,
        [yearMonth]            NVARCHAR(10)   NOT NULL, -- 포맷: 'YYYY-MM' (예: '2026-03')
        [revenue]              BIGINT         NOT NULL, -- 매출액
        [cogs]                 BIGINT         NOT NULL, -- 매출원가 (Cost of Goods Sold)
        [grossProfit]          BIGINT         NOT NULL, -- 매출총이익 (매출액 - 매출원가)
        [operatingExpenses]    BIGINT         NOT NULL, -- 판매비와 관리비
        [operatingIncome]      BIGINT         NOT NULL, -- 영업이익 (매출총이익 - 판관비)
        [nonOperatingIncome]   BIGINT         NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyIncomeStatement_nonOperatingIncome DEFAULT (0), -- 영업외수익
        [nonOperatingExpenses] BIGINT         NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyIncomeStatement_nonOperatingExpenses DEFAULT (0), -- 영업외비용
        [netIncome]            BIGINT         NOT NULL, -- 당기순이익
        [notes]                NVARCHAR(500)  NULL,     -- 특이사항 및 비고
        [createdAt]            DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyIncomeStatement_createdAt DEFAULT (SYSUTCDATETIME()),
        [updatedAt]            DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyIncomeStatement_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_MonthlyIncomeStatement PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_MonthlyIncomeStatement_yearMonth UNIQUE NONCLUSTERED ([yearMonth] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MonthlyIncomeStatement_yearMonth 
        ON dbo.DuksanPortal_MonthlyIncomeStatement ([yearMonth] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_MonthlyIncomeStatement 생성 완료';
END
GO


/* ==============================================================================
   10. [TABLE] DuksanPortal_MonthlyFinancialPosition
   - 월별 재무상태표 (대차대조표: 자산총계, 부채총계, 자본총계)
   ============================================================================== */
IF OBJECT_ID(N'dbo.DuksanPortal_MonthlyFinancialPosition', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_MonthlyFinancialPosition (
        [id]                    NVARCHAR(30)   NOT NULL,
        [yearMonth]             NVARCHAR(10)   NOT NULL, -- 포맷: 'YYYY-MM' (예: '2026-03')
        [currentAssets]         BIGINT         NOT NULL, -- 유동자산
        [nonCurrentAssets]      BIGINT         NOT NULL, -- 비유동자산
        [totalAssets]           BIGINT         NOT NULL, -- 자산총계 (유동 + 비유동)
        [currentLiabilities]    BIGINT         NOT NULL, -- 유동부채
        [nonCurrentLiabilities] BIGINT         NOT NULL, -- 비유동부채
        [totalLiabilities]      BIGINT         NOT NULL, -- 부채총계 (유동 + 비유동)
        [capitalStock]          BIGINT         NOT NULL, -- 자본금
        [capitalAdjustment]     BIGINT         NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyFinancialPosition_capitalAdjustment DEFAULT (0), -- 자본조정/기타
        [retainedEarnings]      BIGINT         NOT NULL, -- 이익잉여금
        [totalEquity]           BIGINT         NOT NULL, -- 자본총계 (자본금 + 자본조정 + 이익잉여금)
        [notes]                 NVARCHAR(500)  NULL,     -- 특이사항 및 비고
        [createdAt]             DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyFinancialPosition_createdAt DEFAULT (SYSUTCDATETIME()),
        [updatedAt]             DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MonthlyFinancialPosition_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_MonthlyFinancialPosition PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_MonthlyFinancialPosition_yearMonth UNIQUE NONCLUSTERED ([yearMonth] ASC)
    );

    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MonthlyFinancialPosition_yearMonth 
        ON dbo.DuksanPortal_MonthlyFinancialPosition ([yearMonth] ASC);

    PRINT N'[CREATE TABLE] dbo.DuksanPortal_MonthlyFinancialPosition 생성 완료';
END
GO


/* ==============================================================================
   11. [VIEW 1] DuksanPortal_V_ActiveMenuTree
   - 1차 대메뉴와 2차 하위 프로그램을 조인하여 완성형 메뉴 트리를 제공하는 뷰
   ============================================================================== */
CREATE OR ALTER VIEW dbo.DuksanPortal_V_ActiveMenuTree
AS
SELECT 
    parent.[id]             AS ParentId,
    parent.[code]           AS ParentCode,
    parent.[name]           AS ParentName,
    parent.[type]           AS ParentType,
    parent.[icon]           AS ParentIcon,
    parent.[sortOrder]      AS ParentSortOrder,
    child.[id]              AS MenuId,
    child.[code]            AS MenuCode,
    child.[name]            AS MenuName,
    child.[type]            AS MenuType,
    child.[path]            AS ProgramPath,
    child.[icon]            AS MenuIcon,
    child.[sortOrder]       AS MenuSortOrder,
    CASE 
        WHEN child.[path] IS NOT NULL AND child.[path] <> '' THEN 1 
        ELSE 0 
    END                     AS HasExecutableRoute
FROM dbo.[DuksanPortal_Menu] parent WITH (NOLOCK)
LEFT JOIN dbo.[DuksanPortal_Menu] child WITH (NOLOCK) ON parent.[code] = child.[parentId]
WHERE parent.[parentId] IS NULL OR parent.[parentId] = '';
GO
PRINT N'[CREATE VIEW] dbo.DuksanPortal_V_ActiveMenuTree 생성 완료';
GO


/* ==============================================================================
   12. [VIEW 2] DuksanPortal_V_UserMenuAccessible
   - 사용자별 인가된 메뉴와 권한 획득 출처(그룹 vs 개인)를 실시간 통합 조회하는 뷰
   ============================================================================== */
CREATE OR ALTER VIEW dbo.DuksanPortal_V_UserMenuAccessible
AS
WITH GroupPermissions AS (
    SELECT 
        uga.userId,
        pg.id       AS GroupId,
        pg.code     AS GroupCode,
        pg.name     AS GroupName,
        gmp.menuId,
        N'GROUP'    AS PermissionSource
    FROM dbo.[DuksanPortal_UserGroupAssignment] uga WITH (NOLOCK)
    INNER JOIN dbo.[DuksanPortal_PermissionGroup] pg WITH (NOLOCK) ON uga.groupId = pg.id
    INNER JOIN dbo.[DuksanPortal_GroupMenuPermission] gmp WITH (NOLOCK) ON pg.id = gmp.groupId
),
DirectPermissions AS (
    SELECT 
        ump.userId,
        NULL        AS GroupId,
        NULL        AS GroupCode,
        NULL        AS GroupName,
        ump.menuId,
        N'DIRECT'   AS PermissionSource
    FROM dbo.[DuksanPortal_UserMenuPermission] ump WITH (NOLOCK)
),
Merged AS (
    SELECT * FROM GroupPermissions
    UNION ALL
    SELECT * FROM DirectPermissions
)
SELECT 
    u.[UserId],
    u.[UserName],
    u.[EmpSeq],
    m.[id]          AS MenuId,
    m.[code]        AS MenuCode,
    m.[name]        AS MenuName,
    m.[type]        AS MenuType,
    m.[parentId]    AS ParentMenuCode,
    m.[path]        AS ProgramPath,
    m.[icon]        AS MenuIcon,
    m.[sortOrder]   AS SortOrder,
    p.[PermissionSource],
    p.[GroupCode],
    p.[GroupName]
FROM Merged p
INNER JOIN dbo.[_TCAUser] u WITH (NOLOCK) ON p.userId = u.UserId
INNER JOIN dbo.[DuksanPortal_Menu] m WITH (NOLOCK) ON p.menuId = m.id;
GO
PRINT N'[CREATE VIEW] dbo.DuksanPortal_V_UserMenuAccessible 생성 완료';
GO


/* ==============================================================================
   13. [VIEW 3] DuksanPortal_V_MonthlyFinancialSummary
   - 손익계산서와 재무상태표를 결합하여 수익성/안정성 재무비율을 자동 계산하는 뷰
   ============================================================================== */
CREATE OR ALTER VIEW dbo.DuksanPortal_V_MonthlyFinancialSummary
AS
SELECT 
    COALESCE(inc.[yearMonth], pos.[yearMonth]) AS YearMonth,
    -- 손익계산서 지표
    ISNULL(inc.[revenue], 0)                   AS Revenue,              -- 매출액
    ISNULL(inc.[cogs], 0)                      AS CostOfGoodsSold,      -- 매출원가
    ISNULL(inc.[grossProfit], 0)               AS GrossProfit,          -- 매출총이익
    ISNULL(inc.[operatingExpenses], 0)         AS OperatingExpenses,    -- 판관비
    ISNULL(inc.[operatingIncome], 0)           AS OperatingIncome,      -- 영업이익
    ISNULL(inc.[netIncome], 0)                 AS NetIncome,            -- 당기순이익
    -- 재무상태표 지표
    ISNULL(pos.[currentAssets], 0)             AS CurrentAssets,        -- 유동자산
    ISNULL(pos.[nonCurrentAssets], 0)          AS NonCurrentAssets,     -- 비유동자산
    ISNULL(pos.[totalAssets], 0)               AS TotalAssets,          -- 자산총계
    ISNULL(pos.[currentLiabilities], 0)        AS CurrentLiabilities,   -- 유동부채
    ISNULL(pos.[nonCurrentLiabilities], 0)     AS NonCurrentLiabilities,-- 비유동부채
    ISNULL(pos.[totalLiabilities], 0)          AS TotalLiabilities,     -- 부채총계
    ISNULL(pos.[totalEquity], 0)               AS TotalEquity,          -- 자본총계
    -- 파생 경영 분석 비율 (Analysis Ratios)
    CASE 
        WHEN ISNULL(inc.[revenue], 0) > 0 
        THEN ROUND(CAST(inc.[operatingIncome] AS FLOAT) / CAST(inc.[revenue] AS FLOAT) * 100, 2)
        ELSE 0 
    END                                        AS OperatingMarginPct,   -- 영업이익률 (%)
    CASE 
        WHEN ISNULL(inc.[revenue], 0) > 0 
        THEN ROUND(CAST(inc.[netIncome] AS FLOAT) / CAST(inc.[revenue] AS FLOAT) * 100, 2)
        ELSE 0 
    END                                        AS NetMarginPct,         -- 순이익률 (%)
    CASE 
        WHEN ISNULL(pos.[totalEquity], 0) > 0 
        THEN ROUND(CAST(pos.[totalLiabilities] AS FLOAT) / CAST(pos.[totalEquity] AS FLOAT) * 100, 2)
        ELSE 0 
    END                                        AS DebtToEquityPct,      -- 부채비율 (%)
    CASE 
        WHEN ISNULL(pos.[currentLiabilities], 0) > 0 
        THEN ROUND(CAST(pos.[currentAssets] AS FLOAT) / CAST(pos.[currentLiabilities] AS FLOAT) * 100, 2)
        ELSE 0 
    END                                        AS CurrentRatioPct       -- 유동비율 (%)
FROM dbo.[DuksanPortal_MonthlyIncomeStatement] inc WITH (NOLOCK)
FULL OUTER JOIN dbo.[DuksanPortal_MonthlyFinancialPosition] pos WITH (NOLOCK) 
    ON inc.[yearMonth] = pos.[yearMonth];
GO
PRINT N'[CREATE VIEW] dbo.DuksanPortal_V_MonthlyFinancialSummary 생성 완료';
GO


/* ==============================================================================
   14. [초기 기본 시드 데이터 삽입 - Initial Seed Settings]
   ============================================================================== */
IF NOT EXISTS (SELECT 1 FROM dbo.DuksanPortal_SystemSetting WHERE [key] = N'serviceName')
BEGIN
    INSERT INTO dbo.DuksanPortal_SystemSetting ([key], [value], [updatedAt])
    VALUES 
        (N'serviceName',       N'DuksanPortal',          SYSUTCDATETIME()),
        (N'timeZone',          N'Asia/Seoul',        SYSUTCDATETIME()),
        (N'alertEmail',        N'ops@duksanbi.local',SYSUTCDATETIME()),
        (N'sessionExpiry',     N'true',              SYSUTCDATETIME()),
        (N'auditLog',          N'true',              SYSUTCDATETIME()),
        (N'roleLimitedMenu',   N'true',              SYSUTCDATETIME()),
        (N'pwMinLength',       N'8',                 SYSUTCDATETIME()),
        (N'pwRequireSpecial',  N'true',              SYSUTCDATETIME()),
        (N'pwRequireNumber',   N'true',              SYSUTCDATETIME()),
        (N'pwRequireUpper',    N'false',             SYSUTCDATETIME()),
        (N'pwMaxAgeDays',      N'90',                SYSUTCDATETIME()),
        (N'pwHistoryCount',    N'3',                 SYSUTCDATETIME());
    PRINT N'[SEED DATA] dbo.DuksanPortal_SystemSetting 기본 설정값 주입 완료';
END
GO

/* ==============================================================================
   15. [PROCEDURES] DuksanPortal 핵심 저장 프로시저 4종
   ============================================================================== */

-- 15.1. dbo.DuksanPortal_USER
CREATE OR ALTER PROCEDURE dbo.DuksanPortal_USER
    @InputUserid NVARCHAR(100),
    @InputPWD    VARCHAR(100),
    @UserName    NVARCHAR(100) = NULL,
    @IsReturn    INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS (
        SELECT 1
        FROM dbo._TCAUser A WITH (NOLOCK)
        WHERE A.UserId   = @InputUserid
        AND A.LoginPwd = CONVERT(VARCHAR(MAX), HASHBYTES('SHA2_512', @InputPWD), 2)
    )
    BEGIN
        SELECT 
            A.UserId                      AS UserId,       -- 1항
            A.LoginPwd                    AS LoginPwd,     -- 2항
            A.UserName                    AS UserName,     -- 3항
            1                             AS LoginStatus,  -- 4항: 1 = 접속 가능
            ISNULL(A.EmpSeq, 0)           AS EmpSeq        -- 5항: 사원의 시스템 키 (EmpSeq)
        FROM dbo._TCAUser A WITH (NOLOCK)
        WHERE A.UserId   = @InputUserid
        AND A.LoginPwd = CONVERT(VARCHAR(MAX), HASHBYTES('SHA2_512', @InputPWD), 2);
    END
    ELSE
    BEGIN
        SELECT 
            @InputUserid                  AS UserId,       -- 1항
            NULL                          AS LoginPwd,     -- 2항
            NULL                          AS UserName,     -- 3항
            2                             AS LoginStatus,  -- 4항: 2 = 접속 불가
            0                             AS EmpSeq;       -- 5항
    END
END
GO
PRINT N'[CREATE/ALTER] dbo.DuksanPortal_USER 생성 완료';
GO

-- 15.2. dbo.DuksanPortal_SP_GetAccessibleMenus
CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_GetAccessibleMenus
    @InputUserId NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;

    -- 1. 사용자 존재 여부 검사
    IF NOT EXISTS (SELECT 1 FROM dbo._TCAUser WITH (NOLOCK) WHERE UserId = @InputUserId)
    BEGIN
        SELECT TOP 0 * FROM dbo.[DuksanPortal_Menu];
        RETURN;
    END

    -- 2. 관리자 권한 확인 (admin 계정 또는 GRP_ADMIN 그룹 소속인 경우 전체 메뉴 반환)
    IF LOWER(@InputUserId) = N'admin' OR EXISTS (
        SELECT 1 
        FROM dbo.[DuksanPortal_UserGroupAssignment] uga WITH (NOLOCK)
        INNER JOIN dbo.[DuksanPortal_PermissionGroup] pg WITH (NOLOCK) ON uga.groupId = pg.id
        WHERE uga.userId = @InputUserId AND pg.code IN (N'GRP_ADMIN', N'ADMIN')
    )
    BEGIN
        SELECT * 
        FROM dbo.[DuksanPortal_Menu] WITH (NOLOCK)
        WHERE [isVisible] = 1
        ORDER BY [type] ASC, [sortOrder] ASC;
        RETURN;
    END

    -- 3. 일반 사용자: 그룹 인가 메뉴 + 개인 직접 인가 메뉴 합집합 (UNION)
    ;WITH UserGroupMenus AS (
        SELECT gmp.menuId
        FROM dbo.[DuksanPortal_UserGroupAssignment] uga WITH (NOLOCK)
        INNER JOIN dbo.[DuksanPortal_GroupMenuPermission] gmp WITH (NOLOCK) ON uga.groupId = gmp.groupId
        WHERE uga.userId = @InputUserId
    ),
    UserDirectMenus AS (
        SELECT ump.menuId
        FROM dbo.[DuksanPortal_UserMenuPermission] ump WITH (NOLOCK)
        WHERE ump.userId = @InputUserId
    ),
    MergedMenuIds AS (
        SELECT menuId FROM UserGroupMenus
        UNION
        SELECT menuId FROM UserDirectMenus
    )
    SELECT m.*
    FROM dbo.[DuksanPortal_Menu] m WITH (NOLOCK)
    INNER JOIN MergedMenuIds mmi ON m.id = mmi.menuId
    WHERE m.[isVisible] = 1
    ORDER BY m.[type] ASC, m.[sortOrder] ASC;
END
GO
PRINT N'[CREATE/ALTER] dbo.DuksanPortal_SP_GetAccessibleMenus 생성 완료';
GO

-- 15.3. dbo.DuksanPortal_SP_GetMonthlyFinancialPosition
CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_GetMonthlyFinancialPosition
    @Year NVARCHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Year IS NULL OR @Year = ''
    BEGIN
        SELECT * 
        FROM dbo.[DuksanPortal_MonthlyFinancialPosition] WITH (NOLOCK)
        ORDER BY [yearMonth] ASC;
    END
    ELSE
    BEGIN
        SELECT * 
        FROM dbo.[DuksanPortal_MonthlyFinancialPosition] WITH (NOLOCK)
        WHERE [yearMonth] LIKE @Year + N'-%'
        ORDER BY [yearMonth] ASC;
    END
END
GO
PRINT N'[CREATE/ALTER] dbo.DuksanPortal_SP_GetMonthlyFinancialPosition 생성 완료';
GO

-- 15.4. dbo.DuksanPortal_SP_GetMonthlyIncomeStatement
CREATE OR ALTER PROCEDURE dbo.DuksanPortal_SP_GetMonthlyIncomeStatement
    @Year NVARCHAR(10) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF @Year IS NULL OR @Year = ''
    BEGIN
        SELECT * 
        FROM dbo.[DuksanPortal_MonthlyIncomeStatement] WITH (NOLOCK)
        ORDER BY [yearMonth] ASC;
    END
    ELSE
    BEGIN
        SELECT * 
        FROM dbo.[DuksanPortal_MonthlyIncomeStatement] WITH (NOLOCK)
        WHERE [yearMonth] LIKE @Year + N'-%'
        ORDER BY [yearMonth] ASC;
    END
END
GO
PRINT N'[CREATE/ALTER] dbo.DuksanPortal_SP_GetMonthlyIncomeStatement 생성 완료';
GO

/* ==============================================================================
   16. [STDCOST MODULE TABLES] 표준원가 관리 모듈 테이블 7종 (15 ~ 21번 개별 스크립트 대응)
   ============================================================================== */

IF OBJECT_ID(N'dbo.DuksanPortal_StdCostVersion', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdCostVersion (
        [versionCode]      NVARCHAR(50)   NOT NULL PRIMARY KEY,
        [versionName]      NVARCHAR(200)  NOT NULL,
        [baseYear]         NVARCHAR(10)   NOT NULL,
        [baseHalf]         NVARCHAR(10)   NOT NULL DEFAULT N'H1',
        [status]           NVARCHAR(30)   NOT NULL DEFAULT N'DRAFT',
        [usdRate]          FLOAT          NOT NULL DEFAULT 1380,
        [eurRate]          FLOAT          NOT NULL DEFAULT 1490,
        [jpyRate]          FLOAT          NOT NULL DEFAULT 9.2,
        [cnyRate]          FLOAT          NOT NULL DEFAULT 192,
        [remark]           NVARCHAR(500)  NULL,
        [lastCalculatedAt] DATETIME2(7)   NULL,
        [confirmedBy]      NVARCHAR(100)  NULL,
        [confirmedAt]      DATETIME2(7)   NULL,
        [createdAt]        DATETIME2(7)   NOT NULL DEFAULT GETDATE(),
        [updatedAt]        DATETIME2(7)   NOT NULL DEFAULT GETDATE()
    );
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdMaterialPrice', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdMaterialPrice (
        [id]               NVARCHAR(100)  NOT NULL PRIMARY KEY,
        [versionCode]      NVARCHAR(50)   NOT NULL,
        [itemCode]         NVARCHAR(50)   NOT NULL,
        [itemName]         NVARCHAR(200)  NOT NULL,
        [itemType]         NVARCHAR(20)   NOT NULL,
        [spec]             NVARCHAR(200)  NULL,
        [unit]             NVARCHAR(20)   NOT NULL DEFAULT N'KG',
        [currency]         NVARCHAR(10)   NOT NULL DEFAULT N'KRW',
        [foreignUnitPrice] FLOAT          NOT NULL DEFAULT 0,
        [exchangeRate]     FLOAT          NOT NULL DEFAULT 1,
        [importDutyRate]   FLOAT          NOT NULL DEFAULT 0,
        [stdUnitPriceKrw]  FLOAT          NOT NULL DEFAULT 0,
        [vendorName]       NVARCHAR(200)  NULL,
        [remark]           NVARCHAR(500)  NULL,
        [updatedAt]        DATETIME2(7)   NOT NULL DEFAULT GETDATE(),
        CONSTRAINT UQ_DuksanPortal_StdMaterialPrice_Ver_Item UNIQUE ([versionCode], [itemCode])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdMaterialPrice_Ver ON dbo.DuksanPortal_StdMaterialPrice ([versionCode]);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdCostCenterRate', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdCostCenterRate (
        [id]              NVARCHAR(100)  NOT NULL PRIMARY KEY,
        [versionCode]     NVARCHAR(50)   NOT NULL,
        [workCenterCode]  NVARCHAR(50)   NOT NULL,
        [workCenterName]  NVARCHAR(200)  NOT NULL,
        [timeUnit]        NVARCHAR(20)   NOT NULL DEFAULT N'MH',
        [directLaborRate] FLOAT          NOT NULL DEFAULT 0,
        [varOverheadRate] FLOAT          NOT NULL DEFAULT 0,
        [fixOverheadRate] FLOAT          NOT NULL DEFAULT 0,
        [stdMonthlyHours] FLOAT          NOT NULL DEFAULT 1600,
        [remark]          NVARCHAR(500)  NULL,
        [updatedAt]       DATETIME2(7)   NOT NULL DEFAULT GETDATE(),
        CONSTRAINT UQ_DuksanPortal_StdCostCenterRate_Ver_WC UNIQUE ([versionCode], [workCenterCode])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdCostCenterRate_Ver ON dbo.DuksanPortal_StdCostCenterRate ([versionCode]);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdBomRouting', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdBomRouting (
        [id]                NVARCHAR(100)  NOT NULL PRIMARY KEY,
        [versionCode]       NVARCHAR(50)   NOT NULL,
        [parentItemCode]    NVARCHAR(50)   NOT NULL,
        [childItemCode]     NVARCHAR(50)   NOT NULL,
        [seqNo]             INT            NOT NULL DEFAULT 1,
        [netQty]            FLOAT          NOT NULL DEFAULT 1,
        [lossRate]          FLOAT          NOT NULL DEFAULT 0,
        [yieldRate]         FLOAT          NOT NULL DEFAULT 100,
        [stdInputQty]       FLOAT          NOT NULL DEFAULT 1,
        [workCenterCode]    NVARCHAR(50)   NULL,
        [stdWorkHours]      FLOAT          NOT NULL DEFAULT 0,
        [isOutsourced]      BIT            NOT NULL DEFAULT 0,
        [outsourceVendor]   NVARCHAR(200)  NULL,
        [outsourceUnitCost] FLOAT          NOT NULL DEFAULT 0,
        [remark]            NVARCHAR(500)  NULL,
        [updatedAt]         DATETIME2(7)   NOT NULL DEFAULT GETDATE(),
        CONSTRAINT UQ_DuksanPortal_StdBomRouting_Ver_Parent_Child UNIQUE ([versionCode], [parentItemCode], [childItemCode])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdBomRouting_Ver_Parent ON dbo.DuksanPortal_StdBomRouting ([versionCode], [parentItemCode]);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdCostRollupResult', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdCostRollupResult (
        [id]                NVARCHAR(100)  NOT NULL PRIMARY KEY,
        [versionCode]       NVARCHAR(50)   NOT NULL,
        [itemCode]          NVARCHAR(50)   NOT NULL,
        [itemName]          NVARCHAR(200)  NOT NULL,
        [itemType]          NVARCHAR(20)   NOT NULL,
        [spec]              NVARCHAR(200)  NULL,
        [unit]              NVARCHAR(20)   NOT NULL DEFAULT N'KG',
        [lowLevelCode]      INT            NOT NULL DEFAULT 0,
        [yieldRate]         FLOAT          NOT NULL DEFAULT 100,
        [slMaterialCost]    FLOAT          NOT NULL DEFAULT 0,
        [slLaborCost]       FLOAT          NOT NULL DEFAULT 0,
        [slVarOverheadCost] FLOAT          NOT NULL DEFAULT 0,
        [slFixOverheadCost] FLOAT          NOT NULL DEFAULT 0,
        [slOutsourceCost]   FLOAT          NOT NULL DEFAULT 0,
        [mlMaterialCost]    FLOAT          NOT NULL DEFAULT 0,
        [mlLaborCost]       FLOAT          NOT NULL DEFAULT 0,
        [mlVarOverheadCost] FLOAT          NOT NULL DEFAULT 0,
        [mlFixOverheadCost] FLOAT          NOT NULL DEFAULT 0,
        [mlOutsourceCost]   FLOAT          NOT NULL DEFAULT 0,
        [totalStdUnitCost]  FLOAT          NOT NULL DEFAULT 0,
        [calculatedAt]      DATETIME2(7)   NOT NULL DEFAULT GETDATE(),
        CONSTRAINT UQ_DuksanPortal_StdCostRollupResult_Ver_Item UNIQUE ([versionCode], [itemCode])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdCostRollupResult_Ver ON dbo.DuksanPortal_StdCostRollupResult ([versionCode]);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdVsActualVariance', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdVsActualVariance (
        [id]                NVARCHAR(100)  NOT NULL PRIMARY KEY,
        [versionCode]       NVARCHAR(50)   NOT NULL,
        [yearMonth]         NVARCHAR(20)   NOT NULL,
        [itemCode]          NVARCHAR(50)   NOT NULL,
        [itemName]          NVARCHAR(200)  NOT NULL,
        [itemType]          NVARCHAR(20)   NOT NULL,
        [unit]              NVARCHAR(20)   NOT NULL DEFAULT N'KG',
        [actualProdQty]     FLOAT          NOT NULL DEFAULT 0,
        [stdUnitCost]       FLOAT          NOT NULL DEFAULT 0,
        [actualUnitCost]    FLOAT          NOT NULL DEFAULT 0,
        [stdTotalCost]      FLOAT          NOT NULL DEFAULT 0,
        [actualTotalCost]   FLOAT          NOT NULL DEFAULT 0,
        [matVariance]       FLOAT          NOT NULL DEFAULT 0,
        [laborVariance]     FLOAT          NOT NULL DEFAULT 0,
        [overheadVariance]  FLOAT          NOT NULL DEFAULT 0,
        [outsourceVariance] FLOAT          NOT NULL DEFAULT 0,
        [priceVariance]     FLOAT          NOT NULL DEFAULT 0,
        [usageVariance]     FLOAT          NOT NULL DEFAULT 0,
        [volumeVariance]    FLOAT          NOT NULL DEFAULT 0,
        [totalVariance]     FLOAT          NOT NULL DEFAULT 0,
        [varianceRate]      FLOAT          NOT NULL DEFAULT 0,
        [analyzedAt]        DATETIME2(7)   NOT NULL DEFAULT GETDATE(),
        CONSTRAINT UQ_DuksanPortal_StdVsActualVariance_Ver_YM_Item UNIQUE ([versionCode], [yearMonth], [itemCode])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdVsActualVariance_Ver_YM ON dbo.DuksanPortal_StdVsActualVariance ([versionCode], [yearMonth]);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_StdBatchJobLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_StdBatchJobLog (
        [id]             NVARCHAR(100)  NOT NULL PRIMARY KEY,
        [procName]       NVARCHAR(100)  NOT NULL,
        [versionCode]    NVARCHAR(50)   NOT NULL,
        [yearMonth]      NVARCHAR(20)   NULL,
        [status]         NVARCHAR(30)   NOT NULL,
        [processedCount] INT            NOT NULL DEFAULT 0,
        [durationMs]     INT            NOT NULL DEFAULT 0,
        [message]        NVARCHAR(1000) NULL,
        [executedBy]     NVARCHAR(100)  NULL,
        [executedAt]     DATETIME2(7)   NOT NULL DEFAULT GETDATE()
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_StdBatchJobLog_Ver_Exec ON dbo.DuksanPortal_StdBatchJobLog ([versionCode], [executedAt] DESC);
END
GO

PRINT N'[TABLE] 표준원가(stdcost) 모듈 테이블 7종 확인/생성 완료';
GO

/* ==============================================================================
   17. [시스템 정의 코드 (System User-Defined Codes) 모듈 테이블 2종]
   ============================================================================== */

IF OBJECT_ID(N'dbo.DuksanPortal_SysCodeMajor', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_SysCodeMajor (
        [majorCode] NVARCHAR(50)  NOT NULL,
        [majorName] NVARCHAR(200) NOT NULL,
        [sortOrder] INT           NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMajor_sortOrder DEFAULT (0),
        [remark]    NVARCHAR(500) NULL,
        [isActive]  BIT           NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMajor_isActive DEFAULT (1),
        [createdAt] DATETIME2(7)  NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMajor_createdAt DEFAULT (SYSUTCDATETIME()),
        [updatedAt] DATETIME2(7)  NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMajor_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_SysCodeMajor PRIMARY KEY CLUSTERED ([majorCode] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_SysCodeMajor_majorName
        ON dbo.DuksanPortal_SysCodeMajor ([majorName] ASC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_SysCodeMinor', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_SysCodeMinor (
        [id]        NVARCHAR(100) NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMinor_id DEFAULT (LOWER(CONVERT(NVARCHAR(36), NEWID()))),
        [majorCode] NVARCHAR(50)  NOT NULL,
        [minorCode] NVARCHAR(50)  NOT NULL,
        [minorName] NVARCHAR(200) NOT NULL,
        [sortOrder] INT           NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMinor_sortOrder DEFAULT (1),
        [remark]    NVARCHAR(500) NULL,
        [dictName]  NVARCHAR(200) NULL,
        [isActive]  BIT           NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMinor_isActive DEFAULT (1),
        [createdAt] DATETIME2(7)  NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMinor_createdAt DEFAULT (SYSUTCDATETIME()),
        [updatedAt] DATETIME2(7)  NOT NULL CONSTRAINT DF_DuksanPortal_SysCodeMinor_updatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_DuksanPortal_SysCodeMinor PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_SysCodeMinor_Major_Minor UNIQUE ([majorCode], [minorCode]),
        CONSTRAINT FK_DuksanPortal_SysCodeMinor_Major FOREIGN KEY ([majorCode])
            REFERENCES dbo.DuksanPortal_SysCodeMajor ([majorCode])
            ON DELETE CASCADE ON UPDATE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_SysCodeMinor_Major_Sort
        ON dbo.DuksanPortal_SysCodeMinor ([majorCode] ASC, [sortOrder] ASC);
END
GO

PRINT N'[TABLE] 시스템 정의 코드(system) 모듈 테이블 2종 확인/생성 완료';
GO

/* ==============================================================================
   18. [IT팀 전용 통합 자산·인프라·라이선스·문서 관리 모듈 테이블 3종]
   ============================================================================== */

IF OBJECT_ID(N'dbo.DuksanPortal_IT_Document', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_IT_Document (
        [docId]           NVARCHAR(30)   NOT NULL,
        [docNo]           INT            NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_docNo DEFAULT (0),
        [category]        NVARCHAR(100)  NOT NULL,
        [title]           NVARCHAR(500)  NOT NULL,
        [author]          NVARCHAR(100)  NULL,
        [regDate]         NVARCHAR(30)   NULL,
        [version]         NVARCHAR(30)   NULL,
        [retention]       NVARCHAR(50)   NULL,
        [officialDocNo]   NVARCHAR(100)  NULL,
        [summary]         NVARCHAR(MAX)  NULL,
        [fullBody]        NVARCHAR(MAX)  NULL,
        [rawTablesJson]   NVARCHAR(MAX)  NULL,
        [htmlSource]      NVARCHAR(MAX)  NULL,
        [tableCount]      INT            NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_tableCount DEFAULT (0),
        [attachmentCount] INT            NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_attachmentCount DEFAULT (0),
        [status]          NVARCHAR(50)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_status DEFAULT (N'미확인'),
        [ownerName]       NVARCHAR(100)  NULL,
        [checkedAt]       NVARCHAR(30)   NULL,
        [webUrl]          NVARCHAR(1000) NULL,
        [sheetName]       NVARCHAR(200)  NULL,
        [createdBy]       NVARCHAR(100)  NULL,
        [updatedBy]       NVARCHAR(100)  NULL,
        [createdAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_createdAt DEFAULT (GETDATE()),
        [updatedAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_Document_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_IT_Document PRIMARY KEY CLUSTERED ([docId] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_Document_Category
        ON dbo.DuksanPortal_IT_Document ([category] ASC, [docNo] ASC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_Document_Status
        ON dbo.DuksanPortal_IT_Document ([status] ASC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_IT_LedgerItem', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_IT_LedgerItem (
        [id]             NVARCHAR(50)   NOT NULL,
        [sheetKey]       NVARCHAR(40)   NOT NULL,
        [sortOrder]      INT            NOT NULL CONSTRAINT DF_DuksanPortal_IT_LedgerItem_sortOrder DEFAULT (0),
        [category]       NVARCHAR(200)  NULL,
        [subCategory]    NVARCHAR(200)  NULL,
        [primaryKey]     NVARCHAR(300)  NULL,
        [title]          NVARCHAR(500)  NULL,
        [status]         NVARCHAR(50)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_LedgerItem_status DEFAULT (N'미확인'),
        [ownerName]      NVARCHAR(100)  NULL,
        [checkedAt]      NVARCHAR(30)   NULL,
        [docId]          NVARCHAR(30)   NULL,
        [sourceLocation] NVARCHAR(200)  NULL,
        [sourceUrl]      NVARCHAR(1000) NULL,
        [fieldsJson]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_IT_LedgerItem_fieldsJson DEFAULT (N'{}'),
        [searchText]     NVARCHAR(MAX)  NULL,
        [remark]         NVARCHAR(1000) NULL,
        [createdBy]      NVARCHAR(100)  NULL,
        [updatedBy]      NVARCHAR(100)  NULL,
        [createdAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_LedgerItem_createdAt DEFAULT (GETDATE()),
        [updatedAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_LedgerItem_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_IT_LedgerItem PRIMARY KEY CLUSTERED ([id] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_LedgerItem_Sheet_Sort
        ON dbo.DuksanPortal_IT_LedgerItem ([sheetKey] ASC, [sortOrder] ASC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_LedgerItem_Sheet_Status
        ON dbo.DuksanPortal_IT_LedgerItem ([sheetKey] ASC, [status] ASC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_LedgerItem_DocId
        ON dbo.DuksanPortal_IT_LedgerItem ([docId] ASC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_IT_ChangeLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_IT_ChangeLog (
        [id]          NVARCHAR(50)   NOT NULL,
        [changedDate] NVARCHAR(30)   NOT NULL,
        [targetSheet] NVARCHAR(60)   NOT NULL,
        [targetId]    NVARCHAR(50)   NOT NULL,
        [fieldName]   NVARCHAR(200)  NOT NULL,
        [beforeValue] NVARCHAR(MAX)  NULL,
        [afterValue]  NVARCHAR(MAX)  NULL,
        [changedBy]   NVARCHAR(100)  NOT NULL,
        [reason]      NVARCHAR(500)  NULL,
        [isAuto]      BIT            NOT NULL CONSTRAINT DF_DuksanPortal_IT_ChangeLog_isAuto DEFAULT (1),
        [createdAt]   DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_IT_ChangeLog_createdAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_IT_ChangeLog PRIMARY KEY CLUSTERED ([id] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_ChangeLog_Created
        ON dbo.DuksanPortal_IT_ChangeLog ([createdAt] DESC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_IT_ChangeLog_Target
        ON dbo.DuksanPortal_IT_ChangeLog ([targetSheet] ASC, [targetId] ASC);
END
GO

PRINT N'[TABLE] IT관리(it) 모듈 테이블 3종 확인/생성 완료';
GO

/* ==============================================================================
   19. [덕산 글로벌 포털 유저별 서비스 접근 권한 테이블 1종]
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

PRINT N'[TABLE] 글로벌 포털 접근 권한(DuksanPortal_GlobalServiceAccess) 테이블 확인/생성 완료';
GO

/* ==============================================================================
   20. [AI 메일 승인 · 자동 답장 워크스페이스 (Human-in-the-Loop) 테이블 4종]
   ============================================================================== */

IF OBJECT_ID(N'dbo.DuksanPortal_MailAccount', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_MailAccount (
        [accountId]         NVARCHAR(60)   NOT NULL,
        [accountName]       NVARCHAR(120)  NOT NULL,
        [emailAddress]      NVARCHAR(200)  NOT NULL,
        [accountType]       NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_Type       DEFAULT (N'PERSONAL'),
        [ownerUserId]       NVARCHAR(100)  NOT NULL,
        [allowedGroupCodes] NVARCHAR(300)  NULL,
        [imapHost]          NVARCHAR(200)  NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_ImapHost   DEFAULT (N'dsoffice.duksan.kr'),
        [imapPort]          INT            NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_ImapPort   DEFAULT (993),
        [imapSecure]        BIT            NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_ImapSec    DEFAULT (1),
        [smtpHost]          NVARCHAR(200)  NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_SmtpHost   DEFAULT (N'dsoffice.duksan.kr'),
        [smtpPort]          INT            NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_SmtpPort   DEFAULT (25),
        [smtpSecure]        BIT            NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_SmtpSec    DEFAULT (0),
        [authUser]          NVARCHAR(200)  NOT NULL,
        [encryptedPassword] NVARCHAR(1000) NOT NULL,
        [targetMailbox]     NVARCHAR(120)  NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_TargetBox  DEFAULT (N'INBOX'),
        [draftsMailbox]     NVARCHAR(120)  NULL,
        [sentMailbox]       NVARCHAR(120)  NULL,
        [signatureText]     NVARCHAR(2000) NULL,
        [syncLookbackDays]  INT            NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_Lookback   DEFAULT (3),
        [autoGenerateDraft] BIT            NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_AutoDraft  DEFAULT (1),
        [isActive]          BIT            NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_IsActive   DEFAULT (1),
        [lastSyncedAt]      DATETIME2(7)   NULL,
        [lastSyncResult]    NVARCHAR(500)  NULL,
        [createdAt]         DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_CreatedAt  DEFAULT (GETDATE()),
        [updatedAt]         DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MailAccount_UpdatedAt  DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_MailAccount PRIMARY KEY CLUSTERED ([accountId] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MailAccount_Owner
        ON dbo.DuksanPortal_MailAccount ([ownerUserId], [accountType], [isActive]);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_MailQueue', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_MailQueue (
        [mailId]               NVARCHAR(80)   NOT NULL,
        [accountId]            NVARCHAR(60)   NOT NULL,
        [imapFolder]           NVARCHAR(120)  NOT NULL CONSTRAINT DF_DuksanPortal_MailQueue_Folder     DEFAULT (N'INBOX'),
        [imapUid]              BIGINT         NOT NULL CONSTRAINT DF_DuksanPortal_MailQueue_Uid        DEFAULT (0),
        [messageIdHeader]      NVARCHAR(300)  NULL,
        [inReplyToHeader]      NVARCHAR(300)  NULL,
        [referencesHeader]     NVARCHAR(2000) NULL,
        [threadKey]            NVARCHAR(300)  NOT NULL,
        [isLatestInThread]     BIT            NOT NULL CONSTRAINT DF_DuksanPortal_MailQueue_Latest     DEFAULT (1),
        [fromName]             NVARCHAR(200)  NULL,
        [fromAddress]          NVARCHAR(200)  NOT NULL,
        [replyToAddress]       NVARCHAR(200)  NULL,
        [toAddresses]          NVARCHAR(1000) NULL,
        [ccAddresses]          NVARCHAR(1000) NULL,
        [subject]              NVARCHAR(500)  NOT NULL,
        [receivedAt]           DATETIME2(7)   NOT NULL,
        [bodyText]             NVARCHAR(MAX)  NULL,
        [bodyHtml]             NVARCHAR(MAX)  NULL,
        [attachmentSummary]    NVARCHAR(1000) NULL,
        [filterReason]         NVARCHAR(200)  NULL,
        [aiCategory]           NVARCHAR(40)   NOT NULL CONSTRAINT DF_DuksanPortal_MailQueue_AiCat      DEFAULT (N'NEEDS_REPLY'),
        [aiPriority]           NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanPortal_MailQueue_AiPrio     DEFAULT (N'NORMAL'),
        [aiSummary]            NVARCHAR(2000) NULL,
        [matchedKnowledgeJson] NVARCHAR(MAX)  NULL,
        [draftTo]              NVARCHAR(1000) NULL,
        [draftCc]              NVARCHAR(1000) NULL,
        [draftSubject]         NVARCHAR(500)  NULL,
        [draftBody]            NVARCHAR(MAX)  NULL,
        [draftTone]            NVARCHAR(30)   NOT NULL CONSTRAINT DF_DuksanPortal_MailQueue_Tone       DEFAULT (N'polite'),
        [status]               NVARCHAR(30)   NOT NULL CONSTRAINT DF_DuksanPortal_MailQueue_Status     DEFAULT (N'PENDING'),
        [assigneeUserId]       NVARCHAR(100)  NULL,
        [assigneeName]         NVARCHAR(100)  NULL,
        [reviewNote]           NVARCHAR(500)  NULL,
        [processedBy]          NVARCHAR(100)  NULL,
        [processedAt]          DATETIME2(7)   NULL,
        [sentMessageId]        NVARCHAR(300)  NULL,
        [isDemo]               BIT            NOT NULL CONSTRAINT DF_DuksanPortal_MailQueue_IsDemo     DEFAULT (0),
        [createdAt]            DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MailQueue_CreatedAt  DEFAULT (GETDATE()),
        [updatedAt]            DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MailQueue_UpdatedAt  DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_MailQueue PRIMARY KEY CLUSTERED ([mailId] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MailQueue_Status_Date
        ON dbo.DuksanPortal_MailQueue ([accountId], [status], [receivedAt] DESC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MailQueue_Thread
        ON dbo.DuksanPortal_MailQueue ([accountId], [threadKey], [receivedAt] DESC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MailQueue_Assignee
        ON dbo.DuksanPortal_MailQueue ([assigneeUserId], [status], [receivedAt] DESC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_MailKnowledge', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_MailKnowledge (
        [kbId]            NVARCHAR(60)   NOT NULL,
        [category]        NVARCHAR(60)   NOT NULL,
        [title]           NVARCHAR(250)  NOT NULL,
        [keywords]        NVARCHAR(500)  NOT NULL,
        [questionPattern] NVARCHAR(1000) NULL,
        [answerGuide]     NVARCHAR(MAX)  NOT NULL,
        [isActive]        BIT            NOT NULL CONSTRAINT DF_DuksanPortal_MailKnowledge_Active    DEFAULT (1),
        [updatedBy]       NVARCHAR(100)  NULL,
        [createdAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MailKnowledge_CreatedAt DEFAULT (GETDATE()),
        [updatedAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_MailKnowledge_UpdatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_MailKnowledge PRIMARY KEY CLUSTERED ([kbId] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MailKnowledge_Cat
        ON dbo.DuksanPortal_MailKnowledge ([category], [isActive]);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_MailActionLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_MailActionLog (
        [id]         BIGINT IDENTITY(1,1) NOT NULL,
        [mailId]     NVARCHAR(80)         NOT NULL,
        [accountId]  NVARCHAR(60)         NULL,
        [actionType] NVARCHAR(40)         NOT NULL,
        [actorId]    NVARCHAR(100)        NOT NULL,
        [actorName]  NVARCHAR(100)        NULL,
        [detail]     NVARCHAR(1000)       NULL,
        [createdAt]  DATETIME2(7)         NOT NULL CONSTRAINT DF_DuksanPortal_MailActionLog_CreatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_MailActionLog PRIMARY KEY CLUSTERED ([id] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_MailActionLog_Mail
        ON dbo.DuksanPortal_MailActionLog ([mailId], [createdAt] DESC);
END
GO

PRINT N'[TABLE] AI 메일 승인 · 자동 답장(DuksanPortal_Mail*) 테이블 4종 확인/생성 완료';
GO

/* ==============================================================================
   28. [업무일지 (IT_0006) 테이블 3종]
   - 업무(WorkTask) 하나에 일지(WorkLog) 여러 건이 달리는 구조, 요청자(WorkTaskRequester) 여러 명
   ============================================================================== */

IF OBJECT_ID(N'dbo.DuksanPortal_WorkTask', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_WorkTask (
        [taskId]       BIGINT IDENTITY(1,1) NOT NULL,
        [teamCode]     NVARCHAR(30)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_teamCode DEFAULT (N'IT'),
        [title]        NVARCHAR(300)  NOT NULL,
        [categoryCode] NVARCHAR(50)   NULL,
        [status]       NVARCHAR(20)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_status DEFAULT (N'진행'),
        [priority]     TINYINT        NULL,
        [difficulty]   TINYINT        NULL,
        [actionPlan]   NVARCHAR(MAX)  NULL,
        [solutionText] NVARCHAR(MAX)  NULL,
        [isLongTerm]   BIT            NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_isLongTerm DEFAULT (0),
        [ownerUserId]  NVARCHAR(100)  NULL,
        [receivedDate] DATE           NULL,
        [followUpDate] DATE           NULL,
        [closedDate]   DATE           NULL,
        [sourceRef]    NVARCHAR(100)  NULL,
        [createdBy]    NVARCHAR(100)  NULL,
        [updatedBy]    NVARCHAR(100)  NULL,
        [createdAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_createdAt DEFAULT (GETDATE()),
        [updatedAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_WorkTask PRIMARY KEY CLUSTERED ([taskId] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_WorkTask_Owner
        ON dbo.DuksanPortal_WorkTask ([teamCode] ASC, [ownerUserId] ASC, [status] ASC, [followUpDate] ASC);
END
GO

-- 장기미결과제 탭(2026-12-24)에서 쓰는 열. 처리예정에 우선순위 '장기'로 넣어 둔 업무는 새 탭으로 옮깁니다.
IF COL_LENGTH(N'dbo.DuksanPortal_WorkTask', N'isLongTerm') IS NULL
BEGIN
    ALTER TABLE dbo.DuksanPortal_WorkTask ADD
        [solutionText] NVARCHAR(MAX) NULL,
        [isLongTerm]   BIT NOT NULL CONSTRAINT DF_DuksanPortal_WorkTask_isLongTerm DEFAULT (0);
    EXEC(N'UPDATE dbo.DuksanPortal_WorkTask SET isLongTerm = 1 WHERE priority = 3 AND sourceRef LIKE N''처리예정%''');
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_WorkLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_WorkLog (
        [logId]          BIGINT IDENTITY(1,1) NOT NULL,
        [taskId]         BIGINT         NOT NULL,
        [workDate]       DATE           NOT NULL,
        [workerUserId]   NVARCHAR(100)  NOT NULL,
        [content]        NVARCHAR(MAX)  NOT NULL,
        [workMinutes]    INT            NULL,
        [reviewerUserId] NVARCHAR(100)  NULL,
        [revNo]          INT            NOT NULL CONSTRAINT DF_DuksanPortal_WorkLog_revNo DEFAULT (1),
        [isDeleted]      BIT            NOT NULL CONSTRAINT DF_DuksanPortal_WorkLog_isDeleted DEFAULT (0),
        [sourceRef]      NVARCHAR(100)  NULL,
        [createdBy]      NVARCHAR(100)  NULL,
        [updatedBy]      NVARCHAR(100)  NULL,
        [createdAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkLog_createdAt DEFAULT (GETDATE()),
        [updatedAt]      DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_WorkLog_updatedAt DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_WorkLog PRIMARY KEY CLUSTERED ([logId] ASC),
        CONSTRAINT FK_DuksanPortal_WorkLog_Task FOREIGN KEY ([taskId])
            REFERENCES dbo.DuksanPortal_WorkTask ([taskId])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_WorkLog_Worker
        ON dbo.DuksanPortal_WorkLog ([workerUserId] ASC, [workDate] DESC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_WorkLog_Task
        ON dbo.DuksanPortal_WorkLog ([taskId] ASC, [workDate] DESC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_WorkLog_Date
        ON dbo.DuksanPortal_WorkLog ([workDate] DESC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_WorkTaskRequester', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_WorkTaskRequester (
        [id]         BIGINT IDENTITY(1,1) NOT NULL,
        [taskId]     BIGINT         NOT NULL,
        [userId]     NVARCHAR(100)  NULL,
        [personName] NVARCHAR(100)  NULL,
        [deptName]   NVARCHAR(100)  NULL,
        CONSTRAINT PK_DuksanPortal_WorkTaskRequester PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT FK_DuksanPortal_WorkTaskRequester_Task FOREIGN KEY ([taskId])
            REFERENCES dbo.DuksanPortal_WorkTask ([taskId]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_WorkTaskRequester_Task
        ON dbo.DuksanPortal_WorkTaskRequester ([taskId] ASC);
END
GO

PRINT N'[TABLE] 업무일지(IT_0006) 테이블 3종 확인/생성 완료';
GO

/* ==============================================================================
   29. [인사 직무조사 · 인사평가 (HR_0001) 테이블 9종]
   - 직무(HR_Job, HR_JobTask) → 부서(HR_JobDept) → 사람(HR_JobAssign) → 연도별 조사표(HR_JobSurvey, HR_JobSurveyDuty)
   - 인사평가(HR_EvalPlan, HR_Evaluation)와 변경 이력(HR_ChangeLog)
   ============================================================================== */

IF OBJECT_ID(N'dbo.DuksanPortal_HR_Job', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_Job (
        [jobId]        BIGINT IDENTITY(1,1) NOT NULL,
        [jobGroup]     NVARCHAR(60)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Group DEFAULT (N''),
        [jobName]      NVARCHAR(100)  NOT NULL,
        [status]       NVARCHAR(10)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Status DEFAULT (N'초안'),
        [overview]     NVARCHAR(MAX)  NULL,
        [purposesJson] NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Purposes DEFAULT (N'[]'),
        [specJson]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Spec DEFAULT (N'{}'),
        [revNo]        INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Rev DEFAULT (1),
        [createdBy]    NVARCHAR(100)  NULL,
        [updatedBy]    NVARCHAR(100)  NULL,
        [createdAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Created DEFAULT (GETDATE()),
        [updatedAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Job_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_Job PRIMARY KEY CLUSTERED ([jobId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_Job_Name UNIQUE ([jobName] ASC)
    );
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobTask', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobTask (
        [taskId]      BIGINT IDENTITY(1,1) NOT NULL,
        [jobId]       BIGINT         NOT NULL,
        [sortOrder]   INT            NOT NULL,
        [unitWork]    NVARCHAR(120)  NOT NULL,
        [processDesc] NVARCHAR(500)  NOT NULL,
        [difficulty]  TINYINT        NOT NULL,
        [proficiency] TINYINT        NOT NULL,
        CONSTRAINT PK_DuksanPortal_HR_JobTask PRIMARY KEY CLUSTERED ([taskId] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobTask_Job FOREIGN KEY ([jobId])
            REFERENCES dbo.DuksanPortal_HR_Job ([jobId]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobTask_Job ON dbo.DuksanPortal_HR_JobTask ([jobId] ASC, [sortOrder] ASC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobDept', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobDept (
        [jobDeptId] BIGINT IDENTITY(1,1) NOT NULL,
        [jobId]     BIGINT         NOT NULL,
        [deptSeq]   INT            NOT NULL,
        [deptName]  NVARCHAR(100)  NOT NULL,
        [headcount] DECIMAL(6,1)   NULL,
        [createdBy] NVARCHAR(100)  NULL,
        [createdAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobDept_Created DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobDept PRIMARY KEY CLUSTERED ([jobDeptId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobDept UNIQUE ([jobId] ASC, [deptSeq] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobDept_Job FOREIGN KEY ([jobId])
            REFERENCES dbo.DuksanPortal_HR_Job ([jobId])
    );
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobAssign', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobAssign (
        [assignId]        BIGINT IDENTITY(1,1) NOT NULL,
        [jobDeptId]       BIGINT         NOT NULL,
        [userId]          NVARCHAR(100)  NOT NULL,
        [reviewer1UserId] NVARCHAR(100)  NULL,
        [reviewer2UserId] NVARCHAR(100)  NULL,
        [isActive]        BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobAssign_Active DEFAULT (1),
        [createdBy]       NVARCHAR(100)  NULL,
        [updatedBy]       NVARCHAR(100)  NULL,
        [createdAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobAssign_Created DEFAULT (GETDATE()),
        [updatedAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobAssign_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobAssign PRIMARY KEY CLUSTERED ([assignId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobAssign UNIQUE ([jobDeptId] ASC, [userId] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobAssign_Dept FOREIGN KEY ([jobDeptId])
            REFERENCES dbo.DuksanPortal_HR_JobDept ([jobDeptId])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobAssign_User ON dbo.DuksanPortal_HR_JobAssign ([userId] ASC, [isActive] ASC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobSurvey', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobSurvey (
        [surveyId]         BIGINT IDENTITY(1,1) NOT NULL,
        [assignId]         BIGINT         NOT NULL,
        [surveyYear]       INT            NOT NULL,
        [status]           NVARCHAR(10)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Status DEFAULT (N'작성중'),
        [positionName]     NVARCHAR(60)   NULL,
        [supervisorName]   NVARCHAR(150)  NULL,
        [subordinateNames] NVARCHAR(300)  NULL,
        [overview]         NVARCHAR(MAX)  NULL,
        [purposesJson]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Purposes DEFAULT (N'[]'),
        [specJson]         NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Spec DEFAULT (N'{}'),
        [careersJson]      NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Careers DEFAULT (N'[]'),
        [returnNote]       NVARCHAR(500)  NULL,
        [reviewed1By]      NVARCHAR(100)  NULL,
        [reviewed1At]      DATETIME2(0)   NULL,
        [reviewed2By]      NVARCHAR(100)  NULL,
        [reviewed2At]      DATETIME2(0)   NULL,
        [sourceRef]        NVARCHAR(100)  NULL,
        [revNo]            INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Rev DEFAULT (1),
        [createdBy]        NVARCHAR(100)  NULL,
        [updatedBy]        NVARCHAR(100)  NULL,
        [createdAt]        DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Created DEFAULT (GETDATE()),
        [updatedAt]        DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobSurvey_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobSurvey PRIMARY KEY CLUSTERED ([surveyId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobSurvey UNIQUE ([assignId] ASC, [surveyYear] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobSurvey_Assign FOREIGN KEY ([assignId])
            REFERENCES dbo.DuksanPortal_HR_JobAssign ([assignId])
    );
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobSurveyDuty', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobSurveyDuty (
        [dutyId]        BIGINT IDENTITY(1,1) NOT NULL,
        [surveyId]      BIGINT         NOT NULL,
        [sortOrder]     INT            NOT NULL,
        [taskId]        BIGINT         NULL,
        [unitWork]      NVARCHAR(120)  NOT NULL,
        [processDesc]   NVARCHAR(500)  NOT NULL,
        [approverRank]  NVARCHAR(30)   NULL,
        [difficulty]    TINYINT        NULL,
        [proficiency]   TINYINT        NULL,
        [freqPeriod]    NVARCHAR(16)   NOT NULL,
        [freqCount]     DECIMAL(10,2)  NOT NULL,
        [durationValue] DECIMAL(10,2)  NOT NULL,
        [durationUnit]  NVARCHAR(4)    NOT NULL,
        [annualHours]   DECIMAL(12,2)  NOT NULL,
        [weightPct]     DECIMAL(6,2)   NOT NULL,
        CONSTRAINT PK_DuksanPortal_HR_JobSurveyDuty PRIMARY KEY CLUSTERED ([dutyId] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobSurveyDuty_Survey FOREIGN KEY ([surveyId])
            REFERENCES dbo.DuksanPortal_HR_JobSurvey ([surveyId]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobSurveyDuty_Survey ON dbo.DuksanPortal_HR_JobSurveyDuty ([surveyId] ASC, [sortOrder] ASC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_EvalPlan', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_EvalPlan (
        [planYear]   INT            NOT NULL,
        [status]     NVARCHAR(10)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Status DEFAULT (N'초안'),
        [stdHours]   INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Hours DEFAULT (2080),
        [configJson] NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Config DEFAULT (N'{}'),
        [openResult] BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Open DEFAULT (0),
        [revNo]      INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Rev DEFAULT (1),
        [updatedBy]  NVARCHAR(100)  NULL,
        [updatedAt]  DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_EvalPlan_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_EvalPlan PRIMARY KEY CLUSTERED ([planYear] ASC)
    );
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_Evaluation', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_Evaluation (
        [evalId]          BIGINT IDENTITY(1,1) NOT NULL,
        [planYear]        INT            NOT NULL,
        [userId]          NVARCHAR(100)  NOT NULL,
        [status]          NVARCHAR(10)   NOT NULL,
        [reviewer1UserId] NVARCHAR(100)  NULL,
        [reviewer2UserId] NVARCHAR(100)  NULL,
        [configJson]      NVARCHAR(MAX)  NOT NULL,
        [itemsJson]       NVARCHAR(MAX)  NOT NULL,
        [scores1Json]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_Evaluation_S1 DEFAULT (N'{}'),
        [scores2Json]     NVARCHAR(MAX)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_Evaluation_S2 DEFAULT (N'{}'),
        [comment1]        NVARCHAR(2000) NULL,
        [comment2]        NVARCHAR(2000) NULL,
        [finalScore]      DECIMAL(5,1)   NULL,
        [finalGrade]      NVARCHAR(10)   NULL,
        [hrNote]          NVARCHAR(1000) NULL,
        [revNo]           INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_Evaluation_Rev DEFAULT (1),
        [createdBy]       NVARCHAR(100)  NULL,
        [updatedBy]       NVARCHAR(100)  NULL,
        [createdAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Evaluation_Created DEFAULT (GETDATE()),
        [updatedAt]       DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_Evaluation_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_Evaluation PRIMARY KEY CLUSTERED ([evalId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_Evaluation UNIQUE ([planYear] ASC, [userId] ASC)
    );
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_ChangeLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_ChangeLog (
        [logId]     BIGINT IDENTITY(1,1) NOT NULL,
        [target]    NVARCHAR(30)   NOT NULL,
        [targetId]  NVARCHAR(120)  NOT NULL,
        [action]    NVARCHAR(60)   NOT NULL,
        [detail]    NVARCHAR(1000) NULL,
        [actor]     NVARCHAR(100)  NOT NULL,
        [createdAt] DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_ChangeLog_Created DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_ChangeLog PRIMARY KEY CLUSTERED ([logId] ASC)
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_ChangeLog_Target ON dbo.DuksanPortal_HR_ChangeLog ([target] ASC, [targetId] ASC, [logId] DESC);
END
GO

PRINT N'[TABLE] 직무조사 · 인사평가(HR_0001) 테이블 9종 확인/생성 완료';
GO

/* ==============================================================================
   30. [인사 직무 입력 설정 · 부서/TF 권한 위임 및 이관 (HR_0000) 테이블 5종]
   - L1~L10 계층형 직무 트리(HR_JobLevelConfig, HR_JobNode)
   - 사내 TF·프로젝트 조직(HR_JobTfOrg, HR_JobTfMember) 및 직무 권한·위임·이관(HR_JobGrant)
   ============================================================================== */

IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobLevelConfig', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobLevelConfig (
        [levelNo]   TINYINT       NOT NULL,
        [levelName] NVARCHAR(40)  NOT NULL,
        [updatedBy] NVARCHAR(100) NULL,
        [updatedAt] DATETIME2(7)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobLevelConfig_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobLevelConfig PRIMARY KEY CLUSTERED ([levelNo] ASC),
        CONSTRAINT CK_DuksanPortal_HR_JobLevelConfig_Range CHECK ([levelNo] BETWEEN 1 AND 10)
    );
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobNode', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobNode (
        [nodeId]            BIGINT IDENTITY(1,1) NOT NULL,
        [parentId]          BIGINT         NULL,
        [levelNo]           TINYINT        NOT NULL,
        [nodeCode]          NVARCHAR(50)   NOT NULL,
        [nodeName]          NVARCHAR(120)  NOT NULL,
        [description]       NVARCHAR(1000) NULL,
        [pathIds]           NVARCHAR(300)  NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_PathIds DEFAULT (N'/'),
        [pathNames]         NVARCHAR(1000) NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_PathNames DEFAULT (N''),
        [defaultDifficulty] TINYINT        NULL,
        [sortOrder]         INT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_Sort DEFAULT (1),
        [isActive]          BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_Active DEFAULT (1),
        [createdBy]         NVARCHAR(100)  NULL,
        [updatedBy]         NVARCHAR(100)  NULL,
        [createdAt]         DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_Created DEFAULT (GETDATE()),
        [updatedAt]         DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobNode_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobNode PRIMARY KEY CLUSTERED ([nodeId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobNode_Code UNIQUE ([nodeCode] ASC),
        CONSTRAINT CK_DuksanPortal_HR_JobNode_Level CHECK ([levelNo] BETWEEN 1 AND 10),
        CONSTRAINT FK_DuksanPortal_HR_JobNode_Parent FOREIGN KEY ([parentId])
            REFERENCES dbo.DuksanPortal_HR_JobNode ([nodeId])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobNode_Parent
        ON dbo.DuksanPortal_HR_JobNode ([parentId] ASC, [sortOrder] ASC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobNode_Path
        ON dbo.DuksanPortal_HR_JobNode ([pathIds] ASC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobTfOrg', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobTfOrg (
        [tfId]         BIGINT IDENTITY(1,1) NOT NULL,
        [tfCode]       NVARCHAR(40)   NOT NULL,
        [tfName]       NVARCHAR(120)  NOT NULL,
        [description]  NVARCHAR(500)  NULL,
        [leaderUserId] NVARCHAR(100)  NULL,
        [validFrom]    DATE           NULL,
        [validTo]      DATE           NULL,
        [isActive]     BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobTfOrg_Active DEFAULT (1),
        [createdBy]    NVARCHAR(100)  NULL,
        [updatedBy]    NVARCHAR(100)  NULL,
        [createdAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobTfOrg_Created DEFAULT (GETDATE()),
        [updatedAt]    DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobTfOrg_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobTfOrg PRIMARY KEY CLUSTERED ([tfId] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobTfOrg_Code UNIQUE ([tfCode] ASC)
    );
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobTfMember', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobTfMember (
        [id]         BIGINT IDENTITY(1,1) NOT NULL,
        [tfId]       BIGINT         NOT NULL,
        [userId]     NVARCHAR(100)  NOT NULL,
        [memberRole] NVARCHAR(60)   NULL,
        [createdAt]  DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobTfMember_Created DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobTfMember PRIMARY KEY CLUSTERED ([id] ASC),
        CONSTRAINT UQ_DuksanPortal_HR_JobTfMember UNIQUE ([tfId] ASC, [userId] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobTfMember_Tf FOREIGN KEY ([tfId])
            REFERENCES dbo.DuksanPortal_HR_JobTfOrg ([tfId]) ON DELETE CASCADE
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobTfMember_User
        ON dbo.DuksanPortal_HR_JobTfMember ([userId] ASC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_HR_JobGrant', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.DuksanPortal_HR_JobGrant (
        [grantId]                BIGINT IDENTITY(1,1) NOT NULL,
        [nodeId]                 BIGINT         NOT NULL,
        [targetType]             NVARCHAR(16)   NOT NULL,
        [targetKey]              NVARCHAR(100)  NOT NULL,
        [targetLabel]            NVARCHAR(150)  NOT NULL,
        [grantRole]              NVARCHAR(16)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobGrant_Role DEFAULT (N'USE'),
        [includeChildren]        BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobGrant_Children DEFAULT (1),
        [effectiveFrom]          DATE           NULL,
        [effectiveTo]            DATE           NULL,
        [isActive]               BIT            NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobGrant_Active DEFAULT (1),
        [transferredFromGrantId] BIGINT         NULL,
        [note]                   NVARCHAR(500)  NULL,
        [createdBy]              NVARCHAR(100)  NULL,
        [updatedBy]              NVARCHAR(100)  NULL,
        [createdAt]              DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobGrant_Created DEFAULT (GETDATE()),
        [updatedAt]              DATETIME2(7)   NOT NULL CONSTRAINT DF_DuksanPortal_HR_JobGrant_Updated DEFAULT (GETDATE()),
        CONSTRAINT PK_DuksanPortal_HR_JobGrant PRIMARY KEY CLUSTERED ([grantId] ASC),
        CONSTRAINT FK_DuksanPortal_HR_JobGrant_Node FOREIGN KEY ([nodeId])
            REFERENCES dbo.DuksanPortal_HR_JobNode ([nodeId])
    );
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobGrant_Target
        ON dbo.DuksanPortal_HR_JobGrant ([targetType] ASC, [targetKey] ASC, [isActive] ASC);
    CREATE NONCLUSTERED INDEX IX_DuksanPortal_HR_JobGrant_Node
        ON dbo.DuksanPortal_HR_JobGrant ([nodeId] ASC, [isActive] ASC);
END
GO

IF OBJECT_ID(N'dbo.DuksanPortal_WorkTask', N'U') IS NOT NULL
   AND COL_LENGTH(N'dbo.DuksanPortal_WorkTask', N'jobNodeId') IS NULL
BEGIN
    ALTER TABLE dbo.DuksanPortal_WorkTask ADD [jobNodeId] BIGINT NULL;
END
GO

PRINT N'[TABLE] 직무 입력 설정 · 부서/TF 권한 위임 및 이관(HR_0000) 테이블 5종 확인/생성 완료';
GO

PRINT N'==============================================================================';
PRINT N'>>> DuksanPortal 데이터베이스 모든 테이블(47종), 뷰(3종), 기본 프로시저 스키마 배포가 완료되었습니다.';
PRINT N'>>> 표준원가 SP 3종 포함 전체 프로시저(7종) 일괄 배포는 Database_SP/00_DuksanPortal_SP_Master.sql을 실행하세요.';
PRINT N'==============================================================================';
GO
