/**
 * DUKSAN Portal IT팀 전용 통합 관리 대장 메타데이터 & 공통 타입 정의
 * (`덕산_관리용_통합본.xlsx` 15개 시트 + `덕산_전체문서_정리.xlsx` 60개 문서 기준)
 */

export type ItSheetKey =
  | "PUBLIC_IP"
  | "PHONE"
  | "IP_ASSIGN"
  | "LICENSE"
  | "LICENSE_COMPARE"
  | "PURCHASE_ORDER"
  | "VENDOR_ACCOUNT"
  | "NETWORK_DEVICE"
  | "PRINTER"
  | "PC_SOFTWARE"
  | "MOBILE_DEVICE"
  | "CONTRACT"
  | "ATTACHMENT";

export type ItFieldDef = {
  key: string;
  label: string;
  width?: string;
  multiline?: boolean;
  secret?: boolean;
  copyable?: boolean;
  isUrl?: boolean;
  showInTable?: boolean;
  placeholder?: string;
  required?: boolean;
};

export type ItSheetMeta = {
  sheetKey: ItSheetKey;
  sheetName: string;
  shortLabel: string;
  idPrefix: string;
  programCode: "IT_0002" | "IT_0003" | "IT_0004" | "IT_0005";
  description: string;
  categoryField?: string;
  subCategoryField?: string;
  fields: ItFieldDef[];
};

export const IT_STATUS_OPTIONS = [
  "미확인",
  "확인완료",
  "사용중",
  "예비",
  "보류",
  "반영완료",
  "종료",
] as const;

export const IT_STATUS_STYLE: Record<string, string> = {
  미확인: "bg-slate-100 text-slate-700 border-slate-300",
  확인완료: "bg-emerald-50 text-emerald-700 border-emerald-200",
  사용중: "bg-blue-50 text-blue-700 border-blue-200",
  예비: "bg-amber-50 text-amber-700 border-amber-200",
  보류: "bg-orange-50 text-orange-700 border-orange-200",
  반영완료: "bg-purple-50 text-purple-700 border-purple-200",
  종료: "bg-rose-50 text-rose-700 border-rose-200",
};

export const IT_DOC_CATEGORIES = [
  "IP",
  "라이선스",
  "업무 메뉴얼",
  "관리용",
  "계약서",
  "덕산약품공업_전사문서",
] as const;

export const IT_SHEET_CONFIG: Record<ItSheetKey, ItSheetMeta> = {
  PUBLIC_IP: {
    sheetKey: "PUBLIC_IP",
    sheetName: "공인IP_서버",
    shortLabel: "공인IP / 서버",
    idPrefix: "PUB",
    programCode: "IT_0002",
    description:
      "공인 IP와 내부 서버 IP(200번대·기타 대역)의 Virtual IP 대응 관계를 관리합니다.",
    categoryField: "지역",
    subCategoryField: "서버명",
    fields: [
      { key: "지역", label: "지역", showInTable: true, placeholder: "안산 / 진천", required: true },
      { key: "공인IP 원문", label: "공인 IP", showInTable: true, copyable: true, placeholder: "220.88.54.XX", required: true },
      { key: "그 외 대역폭", label: "그 외 대역폭", showInTable: true, copyable: true },
      { key: "내부IP 원문", label: "내부 IP (200번대)", showInTable: true, copyable: true, placeholder: "192.168.200.XX", required: true },
      { key: "서버명", label: "사용중 서버명", showInTable: true },
      { key: "비고", label: "비고", showInTable: true, multiline: true },
    ],
  },
  IP_ASSIGN: {
    sheetKey: "IP_ASSIGN",
    sheetName: "IP_배정",
    shortLabel: "IP 배정 현황",
    idPrefix: "IP",
    programCode: "IT_0002",
    description:
      "사업장별 일반 IP와 100번대 IP 배정 현황(공장·층·Gateway·MAC·Hostname)을 통합 관리합니다.",
    categoryField: "구분",
    subCategoryField: "공장 또는 건물",
    fields: [
      { key: "구분", label: "구분", showInTable: true, placeholder: "일반 IP / 100번대 IP", required: true },
      { key: "공장 또는 건물", label: "공장/건물", showInTable: true, placeholder: "1공장 / 2공장 / 진천" },
      { key: "층", label: "층", showInTable: true },
      { key: "Gateway 원문", label: "Gateway", showInTable: true },
      { key: "부서", label: "부서", showInTable: true },
      { key: "이름", label: "사용자/이름", showInTable: true },
      { key: "IP 또는 끝자리", label: "IP/끝자리", showInTable: true, copyable: true, required: true },
      { key: "장비명", label: "장비명", showInTable: true },
      { key: "Hostname", label: "Hostname", showInTable: false, copyable: true },
      { key: "MAC", label: "MAC 주소", showInTable: true, copyable: true },
      { key: "제조사", label: "제조사", showInTable: false },
      { key: "NetBIOS", label: "NetBIOS", showInTable: false },
      { key: "비고", label: "비고", showInTable: true, multiline: true },
    ],
  },
  PHONE: {
    sheetKey: "PHONE",
    sheetName: "전화번호",
    shortLabel: "070 · 내선번호",
    idPrefix: "TEL",
    programCode: "IT_0002",
    description:
      "내선 번호, 070 외부번호(8858-91XX / 8856-11XX), 사용자 및 IP(192.168.1.N)를 관리합니다.",
    categoryField: "부서",
    subCategoryField: "원문 상태",
    fields: [
      { key: "내선", label: "내선번호", showInTable: true, copyable: true, required: true },
      { key: "이름", label: "이름/위치", showInTable: true, required: true },
      { key: "원문 상태", label: "기기상태", showInTable: true, placeholder: "정상 / 미기동" },
      { key: "부서", label: "부서", showInTable: true },
      { key: "IP 원문", label: "IP (192.168.1.N)", showInTable: true, copyable: true },
      { key: "070 전체번호", label: "070 전체번호", showInTable: true, copyable: true },
      { key: "8858-91XX", label: "8858-91XX", showInTable: false, copyable: true },
      { key: "8856-11XX", label: "8856-11XX", showInTable: false, copyable: true },
      { key: "IP 방식", label: "IP 방식", showInTable: true, placeholder: "static / dhcp" },
      { key: "구분", label: "구분", showInTable: true, placeholder: "기존 / 신규" },
      { key: "추가일", label: "추가일", showInTable: false },
    ],
  },
  LICENSE: {
    sheetKey: "LICENSE",
    sheetName: "라이선스",
    shortLabel: "라이선스 통합 대장",
    idPrefix: "LIC",
    programCode: "IT_0003",
    description:
      "MS 볼륨(MAK/VL/KMS), Office 개별, Windows 11 USB, 일반 SW 라이선스 정식 관리 대장입니다.",
    categoryField: "구분",
    subCategoryField: "유형",
    fields: [
      { key: "구분", label: "구분", showInTable: true, placeholder: "Microsoft 볼륨 / Office 개별 / Windows 11 USB / 일반 라이선스", required: true },
      { key: "제품 또는 라이선스", label: "제품/라이선스", showInTable: true, required: true },
      { key: "제품키 또는 시리얼", label: "제품키/시리얼", showInTable: true, copyable: true, secret: true },
      { key: "관리 식별정보", label: "관리 식별정보", showInTable: false },
      { key: "유형", label: "유형", showInTable: true, placeholder: "MAK / 리테일 / USB/개별 / 서버 / 개인용" },
      { key: "수량 또는 활성화 원문", label: "수량/활성화", showInTable: true },
      { key: "사용일 또는 기간 원문", label: "사용일/기간", showInTable: true },
      { key: "설치자 또는 사용자", label: "사용자/설치자", showInTable: true },
      { key: "PC 또는 설치대상", label: "PC/설치대상", showInTable: true },
      { key: "원문 상태", label: "원문 상태", showInTable: true },
      { key: "비고", label: "비고", showInTable: false, multiline: true },
    ],
  },
  LICENSE_COMPARE: {
    sheetKey: "LICENSE_COMPARE",
    sheetName: "라이선스_대조",
    shortLabel: "라이선스 대조",
    idPrefix: "CMP",
    programCode: "IT_0003",
    description:
      "개별 라이선스 문서(MS Office/Windows/MS 제외) 대조용 시트입니다. 구매 수량 합산 제외, 확인된 누락/변경분만 정식 대장으로 반영하세요.",
    categoryField: "개별 문서",
    fields: [
      { key: "개별 문서", label: "개별 문서명", showInTable: true, required: true },
      { key: "원문 상세", label: "원문 상세 내용", showInTable: true, multiline: true, required: true },
    ],
  },
  PURCHASE_ORDER: {
    sheetKey: "PURCHASE_ORDER",
    sheetName: "구매주문",
    shortLabel: "구매주문 이력",
    idPrefix: "ORD",
    programCode: "IT_0003",
    description: "MS 볼륨 및 서버 라이선스 구매 주문 이력(주문번호·부품번호·수량)입니다.",
    categoryField: "주문번호",
    subCategoryField: "부품번호",
    fields: [
      { key: "주문번호", label: "주문번호", showInTable: true, copyable: true, required: true },
      { key: "주문일 및 시작날짜 원문", label: "주문일/시작일", showInTable: true },
      { key: "부품번호", label: "부품번호", showInTable: true, copyable: true },
      { key: "제품명", label: "제품명", showInTable: true, required: true },
      { key: "수량", label: "수량", showInTable: true },
    ],
  },
  VENDOR_ACCOUNT: {
    sheetKey: "VENDOR_ACCOUNT",
    sheetName: "제조사_계정",
    shortLabel: "제조사 포털 계정",
    idPrefix: "VND",
    programCode: "IT_0003",
    description:
      "제조사 라이선스 관리 포털 URL 및 관리자 계정(ID/PW)입니다. 비밀번호는 기본 마스킹 처리됩니다.",
    categoryField: "제조사",
    subCategoryField: "비고",
    fields: [
      { key: "원문번호", label: "No", showInTable: false },
      { key: "제조사", label: "제조사", showInTable: true, required: true },
      { key: "사용프로그램", label: "사용프로그램", showInTable: true, multiline: true, required: true },
      { key: "URL", label: "포털 URL", showInTable: true, isUrl: true, copyable: true },
      { key: "ID", label: "아이디(ID)", showInTable: true, copyable: true, required: true },
      { key: "PW", label: "비밀번호(PW)", showInTable: true, secret: true, copyable: true },
      { key: "비고", label: "비고", showInTable: true },
    ],
  },
  PC_SOFTWARE: {
    sheetKey: "PC_SOFTWARE",
    sheetName: "PC_프로그램",
    shortLabel: "PC · SW 설치현황",
    idPrefix: "PC",
    programCode: "IT_0004",
    description:
      "ASM 자산 보고서 기반 개인/공용 PC별 OS, MAC, 보안정책 및 MS/알PDF/한글/CAD/Adobe 설치 현황입니다.",
    categoryField: "팀",
    subCategoryField: "OS",
    fields: [
      { key: "팀", label: "사업장/팀", showInTable: true },
      { key: "이름", label: "사용자/이름", showInTable: true, required: true },
      { key: "PC명", label: "PC명", showInTable: true, copyable: true, required: true },
      { key: "MAC", label: "MAC 주소", showInTable: true, copyable: true },
      { key: "OS", label: "OS 버전", showInTable: true },
      { key: "정책", label: "보안 정책", showInTable: true },
      { key: "MS", label: "MS Office", showInTable: true },
      { key: "알PDF", label: "알PDF", showInTable: true },
      { key: "한글", label: "한글", showInTable: true },
      { key: "CAD", label: "CAD", showInTable: true },
      { key: "Adobe", label: "Adobe", showInTable: true },
    ],
  },
  NETWORK_DEVICE: {
    sheetKey: "NETWORK_DEVICE",
    sheetName: "네트워크장비",
    shortLabel: "네트워크 장비",
    idPrefix: "NET",
    programCode: "IT_0004",
    description:
      "스위치(L2/L3), 방화벽(FortiGate), AP(Aruba/IPTIME), Call Box 등 물리 네트워크 장비 대장입니다.",
    categoryField: "사업장",
    subCategoryField: "기능",
    fields: [
      { key: "원문번호", label: "No", showInTable: false },
      { key: "관리번호", label: "관리번호", showInTable: true, copyable: true, required: true },
      { key: "IP", label: "IP 주소", showInTable: true, copyable: true, required: true },
      { key: "사업장", label: "사업장", showInTable: true },
      { key: "위치", label: "설치 위치", showInTable: true },
      { key: "기능", label: "기능", showInTable: true, placeholder: "L2 / L3 / 방화벽 / AP / CALL BOX" },
      { key: "메이커", label: "메이커", showInTable: true },
      { key: "모델명", label: "모델명", showInTable: true },
      { key: "관리", label: "관리주체", showInTable: true, placeholder: "덕산 / 인투 / KT" },
      { key: "비고", label: "비고", showInTable: true, multiline: true },
    ],
  },
  PRINTER: {
    sheetKey: "PRINTER",
    sheetName: "프린터",
    shortLabel: "프린터 현황",
    idPrefix: "PRT",
    programCode: "IT_0004",
    description:
      "사업장별 복합기·라벨프린터 보유 및 렌탈·유지보수 업체 관리 현황입니다 (IP 기준: 192.168.100.N).",
    categoryField: "사업장",
    subCategoryField: "부서",
    fields: [
      { key: "원문번호", label: "No", showInTable: false },
      { key: "IP 끝자리", label: "IP(끝자리)", showInTable: true, copyable: true, required: true },
      { key: "관리번호", label: "관리번호", showInTable: true },
      { key: "사업장", label: "사업장", showInTable: true },
      { key: "부서", label: "부서", showInTable: true },
      { key: "위치", label: "위치", showInTable: true },
      { key: "렌탈 여부", label: "렌탈", showInTable: true, placeholder: "유 / 무" },
      { key: "관리업체", label: "관리업체", showInTable: true },
      { key: "메이커", label: "메이커", showInTable: true },
      { key: "제품명", label: "모델명", showInTable: true, required: true },
      { key: "기타", label: "기타/AS 연락처", showInTable: true, multiline: true },
    ],
  },
  MOBILE_DEVICE: {
    sheetKey: "MOBILE_DEVICE",
    sheetName: "모바일기기",
    shortLabel: "모바일 기기",
    idPrefix: "MOB",
    programCode: "IT_0004",
    description: "임직원 모바일 기기(디바이스 ID · 사번 · 이메일) 등록 및 반납 이력을 관리합니다.",
    categoryField: "워크센터",
    subCategoryField: "기기",
    fields: [
      { key: "워크센터", label: "워크센터(팀장명)", showInTable: true },
      { key: "이메일", label: "이메일", showInTable: true, copyable: true },
      { key: "이름", label: "이름", showInTable: true, required: true },
      { key: "사번", label: "사번", showInTable: true, copyable: true },
      { key: "기기", label: "기기명", showInTable: true, required: true },
      { key: "디바이스ID", label: "디바이스 ID", showInTable: true, copyable: true },
    ],
  },
  CONTRACT: {
    sheetKey: "CONTRACT",
    sheetName: "계약관리",
    shortLabel: "유지보수 계약관리",
    idPrefix: "CON",
    programCode: "IT_0005",
    description:
      "IT 유지보수·통신 계약서(ERP, 그룹웨어, 서버/네트워크, 프린터, 홈페이지, KT 일반전화)의 계약기간·금액·갱신을 관리합니다.",
    categoryField: "계약상대방",
    subCategoryField: "갱신방식",
    fields: [
      { key: "계약명", label: "계약명", showInTable: true, required: true },
      { key: "계약상대방", label: "계약상대방", showInTable: true, required: true },
      { key: "계약번호", label: "계약번호", showInTable: true },
      { key: "시작일", label: "시작일", showInTable: true, placeholder: "YYYY-MM-DD" },
      { key: "종료일", label: "종료일", showInTable: true, placeholder: "YYYY-MM-DD" },
      { key: "금액 원", label: "금액(원)", showInTable: true },
      { key: "갱신방식", label: "갱신방식", showInTable: true, placeholder: "자동갱신 / 연간재계약" },
      { key: "비고", label: "비고", showInTable: true, multiline: true },
    ],
  },
  ATTACHMENT: {
    sheetKey: "ATTACHMENT",
    sheetName: "자료목록",
    shortLabel: "첨부 자료목록",
    idPrefix: "ATT",
    programCode: "IT_0005",
    description:
      "전체 60개 문서에 연결된 라이선스 증서, 매뉴얼, 계약서 원본 PDF/XLSX 등 첨부 자료 목록과 다우오피스 다운로드 링크입니다.",
    categoryField: "유형",
    subCategoryField: "문서ID",
    fields: [
      { key: "파일명", label: "파일명", showInTable: true, copyable: true, required: true },
      { key: "원문 크기", label: "크기", showInTable: true },
      { key: "유형", label: "유형", showInTable: true, placeholder: "첨부 / 이미지" },
    ],
  },
};

export type ItLedgerItemDto = {
  id: string;
  sheetKey: ItSheetKey;
  sortOrder: number;
  category: string | null;
  subCategory: string | null;
  primaryKey: string | null;
  title: string | null;
  status: string;
  ownerName: string | null;
  checkedAt: string | null;
  docId: string | null;
  docTitle?: string | null;
  sourceLocation: string | null;
  sourceUrl: string | null;
  fields: Record<string, string>;
  remark: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string;
};

export type ItDocumentSummaryDto = {
  docId: string;
  docNo: number;
  category: string;
  title: string;
  author: string | null;
  regDate: string | null;
  version: string | null;
  retention: string | null;
  officialDocNo: string | null;
  summary: string | null;
  tableCount: number;
  attachmentCount: number;
  hasHtmlSource: boolean;
  status: string;
  ownerName: string | null;
  checkedAt: string | null;
  webUrl: string | null;
  sheetName: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string;
};

export type ItDocumentRawTable = {
  title: string;
  rows: string[][];
};

export type ItDocumentDetailDto = ItDocumentSummaryDto & {
  fullBody: string | null;
  rawTables: ItDocumentRawTable[];
  htmlSource: string | null;
  attachments: ItLedgerItemDto[];
  linkedItemCount: number;
};

export type ItChangeLogDto = {
  id: string;
  changedDate: string;
  targetSheet: string;
  targetId: string;
  fieldName: string;
  beforeValue: string | null;
  afterValue: string | null;
  changedBy: string;
  reason: string | null;
  isAuto: boolean;
  createdAt: string;
};

export type ItSubnetPreset = {
  prefix: string;
  label: string;
  factory: string;
  floor: string;
  gateway: string;
  kind: "PHONE" | "PC" | "SERVER";
};

export const IT_SUBNET_PRESETS: ItSubnetPreset[] = [
  { prefix: "192.168.1.", label: "192.168.1.x — 전화기 망 (070/내선)", factory: "안산", floor: "", gateway: "1", kind: "PHONE" },
  { prefix: "192.168.101.", label: "192.168.101.x — 1공장 1층", factory: "1공장", floor: "1", gateway: "101", kind: "PC" },
  { prefix: "192.168.102.", label: "192.168.102.x — 1공장 2층", factory: "1공장", floor: "2", gateway: "102", kind: "PC" },
  { prefix: "192.168.103.", label: "192.168.103.x — 1공장 3층 (품질)", factory: "1공장", floor: "3", gateway: "103", kind: "PC" },
  { prefix: "192.168.106.", label: "192.168.106.x — 2공장 1층 (공무/생산)", factory: "2공장", floor: "1", gateway: "106", kind: "PC" },
  { prefix: "192.168.107.", label: "192.168.107.x — 2공장 3층 (연구소)", factory: "2공장", floor: "3", gateway: "107", kind: "PC" },
  { prefix: "192.168.100.", label: "192.168.100.x — 안산 100번대 (전산/장비)", factory: "1공장", floor: "", gateway: "100", kind: "PC" },
  { prefix: "192.168.200.", label: "192.168.200.x — 안산 200번대 (서버)", factory: "안산", floor: "", gateway: "200", kind: "SERVER" },
  { prefix: "192.168.50.", label: "192.168.50.x — 진천 1층 (관리/출고)", factory: "진천", floor: "1", gateway: "50", kind: "PC" },
  { prefix: "192.168.60.", label: "192.168.60.x — 진천 (생산/품질)", factory: "진천", floor: "2", gateway: "60", kind: "PC" },
  { prefix: "192.168.41.", label: "192.168.41.x — 진천 41대역", factory: "진천", floor: "1", gateway: "41", kind: "PC" },
];
