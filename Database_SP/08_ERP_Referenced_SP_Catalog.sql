/****** 
    DuksanPortal - 영림원 ERP(K-System) 연동 호출 저장 프로시저(SP) 카탈로그 및 검증 스크립트
    주의사항 : 본 파일의 SP 16종은 영림원 ERP 표준/사이트 커스텀 프로시저이므로 CREATE/ALTER 하지 않으며,
               운영/테스트 DB에서 필수 연동 SP 16종의 존재 여부만 안전하게 점검(SELECT)합니다.
******/
SET NOCOUNT ON;
GO

SELECT
    v.SeqNo,
    v.ProcName,
    v.ScreenCode,
    v.ServiceSeq,
    v.WorkingTag,
    v.ActionFile,
    v.Purpose,
    CASE
        WHEN OBJECT_ID(v.ProcName, N'P') IS NOT NULL THEN N'SP 존재'
        ELSE N'미존재 (확인 필요)'
    END AS DbStatus
FROM (
    VALUES
        (1,  N'dbo._SPUDelvInBuyingAccQuery',           N'STDCOST_0006', 3528,     N'',  N'src/app/actions/stdcost/stdcost-0006.ts', N'구매/외주 입고정산 단가 조회'),
        (2,  N'dbo.duksan_SPDSFCMatInputListQuery',     N'STDCOST_0007', 93520055, N'',  N'src/app/actions/stdcost/stdcost-0007.ts', N'생산 자재 투입 내역 조회 (덕산 커스텀)'),
        (3,  N'dbo._SPDSFCWorkReportQuery',             N'STDCOST_0008', 2909,     N'S', N'src/app/actions/stdcost/stdcost-0008.ts', N'생산 실적(작업보고) 조회'),
        (4,  N'dbo._SESMZItemListQuery',                N'STDCOST_0009, 0010', 4546, N'', N'src/app/actions/stdcost/stdcost-0009.ts, stdcost-0010.ts', N'제품별 관리회계 계정과목별 원가 명세 조회'),
        (5,  N'dbo._SESMCProdFGoodCostQuery',           N'STDCOST_0010', 3135,     N'',  N'src/app/actions/stdcost/stdcost-0010.ts', N'실제원가(제품별 제조원가) 집계 조회'),
        (6,  N'dbo._SPDBOMListQuery',                   N'STDCOST_0011', 1874,     N'',  N'src/app/actions/stdcost/stdcost-0011.ts', N'ERP 표준 BOM 정전개 리스트 조회'),
        (7,  N'dbo._SPDBOMTreeQuery',                   N'STDCOST_0011', 1874,     N'',  N'src/app/actions/stdcost/stdcost-0011.ts', N'ERP 표준 BOM 다단계 트리 조회'),
        (8,  N'dbo._SPDReversBOMQuery',                 N'STDCOST_0012', 1730,     N'',  N'src/app/actions/stdcost/stdcost-0012.ts', N'ERP BOM 역전개(모품목 추적) 조회'),
        (9,  N'dbo._SSLImpDelvMasterQuery',             N'STDCOST_0013', 4761,     N'',  N'src/app/actions/stdcost/stdcost-0013.ts', N'수입원가 통관/입고 마스터 조회'),
        (10, N'dbo._SSLImpDelvSheetQuery',              N'STDCOST_0013', 4761,     N'',  N'src/app/actions/stdcost/stdcost-0013.ts', N'수입원가 입고 품목 상세 시트 조회'),
        (11, N'dbo._SSLImpDelvCostDivQuery',            N'STDCOST_0013', 4761,     N'',  N'src/app/actions/stdcost/stdcost-0013.ts', N'수입 부대비용 전표/항목별 내역 조회'),
        (12, N'dbo._SSLImpDelvCostDivItemQuery',        N'STDCOST_0013', 4761,     N'',  N'src/app/actions/stdcost/stdcost-0013.ts', N'수입 부대비용 품목별 배부 상세 조회'),
        (13, N'dbo._SESMCProdMatInputQuery',            N'STDCOST_0014', 3125,     N'',  N'src/app/actions/stdcost/stdcost-0014.ts', N'원재료 소모원가(투입수량·소모단가·금액) 조회'),
        (14, N'dbo._SESMCProdFGoodCostForProcMngQuery', N'STDCOST_0015', 3135,     N'',  N'src/app/actions/stdcost/stdcost-0015.ts', N'실제원가(제품별·공정별 제조원가) 조회'),
        (15, N'dbo.duksan_SPDSFCWorkReportQuery',       N'STDCOST_0016', 6283,     N'S', N'src/app/actions/stdcost/stdcost-0016.ts', N'생산 가동율 및 작업/설비 공수 조회 (덕산 커스텀)'),
        (16, N'dbo._SPDSFCWorkReportPharmQueryStatus2', N'STDCOST_0016', 6283,     N'S', N'src/app/actions/stdcost/stdcost-0016.ts', N'생산실적 진행상태 매핑 조회')
) AS v(SeqNo, ProcName, ScreenCode, ServiceSeq, WorkingTag, ActionFile, Purpose)
ORDER BY v.SeqNo ASC;
GO

