/****** 
    DuksanPortal - 영림원 ERP(K-System) 연동 참조 테이블/뷰 카탈로그 및 존재 여부 검증 스크립트
    주의사항 : 본 파일의 객체들은 영림원 ERP 원천 테이블/뷰이므로 CREATE/DROP 하지 않으며,
               운영/테스트 DB에서 필수 연동 테이블 23종의 존재 여부만 안전하게 점검(SELECT)합니다.
******/
SET NOCOUNT ON;
GO

SELECT
    v.SeqNo,
    v.ObjectName,
    v.DomainCategory,
    v.AccessMode,
    v.UsedInModules,
    CASE
        WHEN OBJECT_ID(v.ObjectName, N'U') IS NOT NULL THEN N'TABLE 존재'
        WHEN OBJECT_ID(v.ObjectName, N'V') IS NOT NULL THEN N'VIEW 존재'
        ELSE N'미존재 (확인 필요)'
    END AS DbStatus
FROM (
    VALUES
        (1,  N'dbo._TCAUser',                  N'시스템/계정',   N'SELECT / UPDATE(비밀번호)', N'auth, user-auth, user-password, DuksanPortal_USER'),
        (2,  N'dbo.duksan_TDAItem',            N'기준정보/품목', N'SELECT (읽기전용)',         N'STDCOST_0001, STDCOST_0005'),
        (3,  N'dbo._TDAItem',                  N'기준정보/품목', N'SELECT (읽기전용)',         N'STDCOST_0001~0004, 0011~0013, DuksanPortal_SP_STDCOST_VARIANCE_BATCH'),
        (4,  N'dbo._TDAItemAsset',             N'기준정보/품목', N'SELECT (읽기전용)',         N'STDCOST_0009~0012, 0014, 0015'),
        (5,  N'dbo._TDAUnit',                  N'기준정보/단위', N'SELECT (읽기전용)',         N'STDCOST_0002, 0004, 0011, 0012'),
        (6,  N'dbo._TDACurr',                  N'기준정보/통화', N'SELECT (읽기전용)',         N'STDCOST_0013'),
        (7,  N'dbo._TDACust',                  N'기준정보/거래처', N'SELECT (읽기전용)',       N'STDCOST_0013'),
        (8,  N'dbo._TDADept',                  N'기준정보/부서', N'SELECT (읽기전용)',         N'STDCOST_0013'),
        (9,  N'dbo._TDAEmp',                   N'기준정보/사원', N'SELECT (읽기전용)',         N'STDCOST_0013'),
        (10, N'dbo._TACSlipRow',               N'회계/전표',     N'SELECT (읽기전용)',         N'STDCOST_0013'),
        (11, N'dbo._TESMDCostKey',             N'원가/결산키',   N'SELECT (읽기전용)',         N'STDCOST_0001~0004, 0009~0012, 0015, DuksanPortal_SP_STDCOST_VARIANCE_BATCH'),
        (12, N'dbo._TESMCProdFGoodCostResult', N'원가/제품원가', N'SELECT (읽기전용)',         N'STDCOST_0001~0004, 0009~0012, 0015, DuksanPortal_SP_STDCOST_VARIANCE_BATCH'),
        (13, N'dbo._TESMBAccount',             N'원가/계정과목', N'SELECT (읽기전용)',         N'STDCOST_0001, 0002, 0004, 0009, DuksanPortal_SP_STDCOST_VARIANCE_BATCH'),
        (14, N'dbo._TESMGMatInput',            N'원가/자재투입', N'SELECT (읽기전용)',         N'STDCOST_0001'),
        (15, N'dbo._TPDBOM',                   N'생산/BOM',      N'SELECT (읽기전용)',         N'STDCOST_0011, STDCOST_0012'),
        (16, N'dbo._TPDBaseWorkCenter',        N'생산/워크센터', N'SELECT (읽기전용)',         N'STDCOST_0001, STDCOST_0002'),
        (17, N'dbo._TPDBaseProcess',           N'생산/공정',     N'SELECT (읽기전용)',         N'STDCOST_0015'),
        (18, N'dbo._TPDSFCWorkReport',         N'생산/작업실적', N'SELECT (읽기전용)',         N'STDCOST_0001, STDCOST_0002'),
        (19, N'dbo._TPDSFCMatInput',           N'생산/자재투입', N'SELECT (읽기전용)',         N'STDCOST_0002'),
        (20, N'dbo._TPUBuyingAcc',             N'구매/매입정산', N'SELECT (읽기전용)',         N'STDCOST_0001~0003, 0011, 0012'),
        (21, N'dbo._TUIImpDelv',               N'수입/입고마스터', N'SELECT (읽기전용)',       N'STDCOST_0001, STDCOST_0013'),
        (22, N'dbo._TUIImpDelvItem',           N'수입/입고품목', N'SELECT (읽기전용)',         N'STDCOST_0001, STDCOST_0013'),
        (23, N'dbo._TUIImpDelvCostDiv',        N'수입/부대비용', N'SELECT (읽기전용)',         N'STDCOST_0013')
) AS v(SeqNo, ObjectName, DomainCategory, AccessMode, UsedInModules)
ORDER BY v.SeqNo ASC;
GO

