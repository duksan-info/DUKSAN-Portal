/****** Object: Views for DuksanPortal ******/
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- 1. 활성 메뉴 트리 결합 뷰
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

-- 2. 사용자별 인가 메뉴 실시간 결합 뷰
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
    m.userId,
    m.GroupId,
    m.GroupCode,
    m.GroupName,
    m.PermissionSource,
    menu.[id]           AS MenuId,
    menu.[code]         AS MenuCode,
    menu.[name]         AS MenuName,
    menu.[type]         AS MenuType,
    menu.[parentId]     AS ParentMenuCode,
    menu.[path]         AS ProgramPath,
    menu.[icon]         AS MenuIcon,
    menu.[sortOrder]    AS MenuSortOrder
FROM Merged m
INNER JOIN dbo.[DuksanPortal_Menu] menu WITH (NOLOCK) ON m.menuId = menu.id
WHERE menu.[isVisible] = 1;
GO

-- 3. 손익계산서 + 재무상태표 결합 경영 지표 뷰
CREATE OR ALTER VIEW dbo.DuksanPortal_V_MonthlyFinancialSummary
AS
SELECT 
    COALESCE(i.[yearMonth], f.[yearMonth]) AS [yearMonth],
    -- 손익 요약
    i.[revenue],
    i.[cogs],
    i.[grossProfit],
    i.[operatingIncome],
    i.[netIncome],
    -- 재무 요약
    f.[currentAssets],
    f.[nonCurrentAssets],
    f.[totalAssets],
    f.[currentLiabilities],
    f.[nonCurrentLiabilities],
    f.[totalLiabilities],
    f.[capitalStock],
    f.[retainedEarnings],
    f.[totalEquity],
    -- 파생 비율 (%)
    CASE 
        WHEN i.[revenue] > 0 THEN ROUND(CAST(i.[operatingIncome] AS FLOAT) / CAST(i.[revenue] AS FLOAT) * 100, 2)
        ELSE 0 
    END AS [operatingMarginPct], -- 영업이익률
    CASE 
        WHEN f.[totalEquity] > 0 THEN ROUND(CAST(f.[totalLiabilities] AS FLOAT) / CAST(f.[totalEquity] AS FLOAT) * 100, 2)
        ELSE 0 
    END AS [debtRatioPct], -- 부채비율
    CASE 
        WHEN f.[currentLiabilities] > 0 THEN ROUND(CAST(f.[currentAssets] AS FLOAT) / CAST(f.[currentLiabilities] AS FLOAT) * 100, 2)
        ELSE 0 
    END AS [currentRatioPct] -- 유동비율
FROM dbo.[DuksanPortal_MonthlyIncomeStatement] i WITH (NOLOCK)
FULL OUTER JOIN dbo.[DuksanPortal_MonthlyFinancialPosition] f WITH (NOLOCK) ON i.[yearMonth] = f.[yearMonth];
GO
