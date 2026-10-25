import sql from 'mssql';
import dotenv from 'dotenv';
dotenv.config();

const config = {
  server: '220.88.54.76',
  port: 21433,
  user: 'genuine',
  password: process.env.ERP_PASSWORD || 'Duksan209#',
  database: 'DUKSAN',
  options: {
    encrypt: true,
    trustServerCertificate: true,
  }
};

const FUNCTIONS = [
  { id: 'FN_OPER', name: '운영관리', sort: 1 },
  { id: 'FN_BASE', name: '기본정보', sort: 2 },
  { id: 'FN_HR', name: '인사관리', sort: 3 },
  { id: 'FN_PAY', name: '급여관리', sort: 4 },
  { id: 'FN_ACC', name: '회계관리', sort: 5 },
  { id: 'FN_SALE', name: '영업관리', sort: 6 },
  { id: 'FN_LOGIS', name: '물류관리', sort: 7 },
  { id: 'FN_PROD', name: '생산관리', sort: 8 },
  { id: 'FN_QA', name: '품질관리', sort: 9 },
  { id: 'FN_PURC', name: '구매관리', sort: 10 },
  { id: 'FN_ABC', name: '활동기준원가', sort: 11 },
  { id: 'FN_EIS', name: '경영자정보', sort: 12 },
  { id: 'FN_INIT', name: '초기입력', sort: 13 },
  { id: 'FN_ESS', name: 'ESS', sort: 14 },
  { id: 'FN_MOB', name: '모바일', sort: 15 },
  { id: 'FN_YEAREND', name: '연말(중도)정산관리', sort: 16 },
  { id: 'FN_CUSTOM', name: '추가개발', sort: 17 },
  { id: 'FN_WEB', name: '웹', sort: 18 },
  { id: 'FN_KSTUDIO', name: 'K-Studio(고객사AS)', sort: 19 },
  { id: 'FN_PROAS', name: 'ProAS 패치', sort: 20 },
];

const SALE_ROOT_PROCESSES = [
  { id: 'PROC_SALE_BASE', name: '기본정보', sort: 1 },
  { id: 'PROC_SALE_PLAN', name: '영업계획', sort: 2 },
  { id: 'PROC_SALE_DOMESTIC', name: '국내영업', sort: 3 },
  { id: 'PROC_SALE_EXPORT', name: '수출영업', sort: 4 },
  { id: 'PROC_SALE_PIC_CHG', name: '담당자변경', sort: 5 },
  { id: 'PROC_SALE_ANALYZE', name: '실적분석', sort: 6 },
  { id: 'PROC_SALE_CLOSE', name: '마감관리', sort: 7 },
  { id: 'PROC_SALE_PLAN_W', name: '영업계획(W)', sort: 8 },
  { id: 'PROC_SALE_AS_B2B', name: 'AS관리(B2B)', sort: 9 },
  { id: 'PROC_SALE_AS_B2C', name: 'AS관리(B2C)-사전협의 필요', sort: 10 },
  { id: 'PROC_SALE_VOC', name: '고객불만', sort: 11 },
  { id: 'PROC_SALE_ACTION', name: '영업활동관리', sort: 12 },
];

const SALE_BASE_CHILDREN = [
  { id: 'PROC_SALE_ITEM', name: '품목', sort: 1, word: '품목', program: 'PRG_ITEM_MASTER' },
  { id: 'PROC_SALE_MODEL', name: '모델', sort: 2, word: '모델' },
  { id: 'PROC_SALE_OPTION', name: '옵션/세트품목', sort: 3, word: '옵션/세트품목' },
  { id: 'PROC_SALE_CUST', name: '거래처', sort: 4, word: '거래처', program: 'PRG_CUSTOMER_REG' },
  { id: 'PROC_SALE_CREDIT', name: '여신관리', sort: 5, word: '여신관리', program: 'PRG_CREDIT_LIMIT' },
  { id: 'PROC_SALE_PRICE', name: '판매단가', sort: 6, word: '판매단가', program: 'PRG_PRICE_POLICY' },
  { id: 'PROC_SALE_BASE_ETC', name: '기타정보', sort: 7, word: '기타정보' },
];

const SALE_DOMESTIC_CHILDREN = [
  { id: 'PROC_SALE_DOM_EST', name: '견적관리', sort: 1, word: '견적관리' },
  { id: 'PROC_SALE_DOM_ORD', name: '수주관리', sort: 2, word: '수주관리', program: 'PRG_ORDER_DAILY' },
  { id: 'PROC_SALE_DOM_SHIP', name: '출하관리', sort: 3, word: '출하관리' },
  { id: 'PROC_SALE_DOM_BILL', name: '청구관리', sort: 4, word: '청구관리' },
  { id: 'PROC_SALE_DOM_SALES', name: '매출처리', sort: 5, word: '매출처리', program: 'PRG_SALES_DASHBOARD' },
  { id: 'PROC_SALE_DOM_RCV', name: '입금관리', sort: 6, word: '입금관리' },
  { id: 'PROC_SALE_DOM_PRE', name: '선수금관리', sort: 7, word: '선수금관리' },
  { id: 'PROC_SALE_DOM_ETAX', name: '전자세금계산서', sort: 8, word: '전자세금계산서' },
];

async function seed() {
  const pool = await sql.connect(config);
  console.log('Connected to MSSQL DUKSAN');

  // 1. Functions
  for (const fn of FUNCTIONS) {
    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.DuksanBI_MenuFunction WHERE functionId = '${fn.id}')
      BEGIN
        INSERT INTO dbo.DuksanBI_MenuFunction (functionId, functionCode, functionName, sortOrder, wordName, isVisible, appType, remark)
        VALUES ('${fn.id}', '${fn.id}', N'${fn.name}', ${fn.sort}, N'${fn.name}', 1, 'Web', N'');
      END
      ELSE
      BEGIN
        UPDATE dbo.DuksanBI_MenuFunction
        SET functionName = N'${fn.name}', sortOrder = ${fn.sort}
        WHERE functionId = '${fn.id}';
      END
    `);
  }
  console.log('Functions seeded/updated successfully!');

  // 2. Sales Root Processes
  for (const proc of SALE_ROOT_PROCESSES) {
    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.DuksanBI_MenuProcess WHERE processId = '${proc.id}')
      BEGIN
        INSERT INTO dbo.DuksanBI_MenuProcess (processId, functionId, parentProcessId, processName, processSort, wordName)
        VALUES ('${proc.id}', 'FN_SALE', NULL, N'${proc.name}', ${proc.sort}, N'${proc.name}');
      END
      ELSE
      BEGIN
        UPDATE dbo.DuksanBI_MenuProcess
        SET processName = N'${proc.name}', processSort = ${proc.sort}, functionId = 'FN_SALE', parentProcessId = NULL
        WHERE processId = '${proc.id}';
      END
    `);
  }
  console.log('Sales root processes seeded/updated successfully!');

  // 3. Sales Base Children (기본정보 하위)
  for (const c of SALE_BASE_CHILDREN) {
    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.DuksanBI_MenuProcess WHERE processId = '${c.id}')
      BEGIN
        INSERT INTO dbo.DuksanBI_MenuProcess (processId, functionId, parentProcessId, processName, processSort, wordName, defaultProgramId)
        VALUES ('${c.id}', 'FN_SALE', 'PROC_SALE_BASE', N'${c.name}', ${c.sort}, N'${c.word || c.name}', ${c.program ? `'${c.program}'` : 'NULL'});
      END
      ELSE
      BEGIN
        UPDATE dbo.DuksanBI_MenuProcess
        SET processName = N'${c.name}', processSort = ${c.sort}, functionId = 'FN_SALE', parentProcessId = 'PROC_SALE_BASE', wordName = N'${c.word || c.name}', defaultProgramId = ${c.program ? `'${c.program}'` : 'NULL'}
        WHERE processId = '${c.id}';
      END
    `);
  }
  console.log('Sales base children seeded/updated successfully!');

  // 4. Sales Domestic Children (국내영업 하위)
  for (const c of SALE_DOMESTIC_CHILDREN) {
    await pool.request().query(`
      IF NOT EXISTS (SELECT 1 FROM dbo.DuksanBI_MenuProcess WHERE processId = '${c.id}')
      BEGIN
        INSERT INTO dbo.DuksanBI_MenuProcess (processId, functionId, parentProcessId, processName, processSort, wordName, defaultProgramId)
        VALUES ('${c.id}', 'FN_SALE', 'PROC_SALE_DOMESTIC', N'${c.name}', ${c.sort}, N'${c.word || c.name}', ${c.program ? `'${c.program}'` : 'NULL'});
      END
      ELSE
      BEGIN
        UPDATE dbo.DuksanBI_MenuProcess
        SET processName = N'${c.name}', processSort = ${c.sort}, functionId = 'FN_SALE', parentProcessId = 'PROC_SALE_DOMESTIC', wordName = N'${c.word || c.name}', defaultProgramId = ${c.program ? `'${c.program}'` : 'NULL'}
        WHERE processId = '${c.id}';
      END
    `);
  }
  console.log('Sales domestic children seeded/updated successfully!');

  await pool.close();
  console.log('All done!');
}

seed().catch(err => {
  console.error('Seeding error:', err);
  process.exit(1);
});
