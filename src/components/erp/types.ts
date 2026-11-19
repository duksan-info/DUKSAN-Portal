export type ErpTab = {
  id: string;
  title: string;
  code: string;
  programCode?: string | null;
  closable: boolean;
  path?: string;
  badge?: string;
};

export type ProgramGridRow = {
  id: string;
  rowCode: string; // "A"
  internalCode: string; // 화면내부코드
  screenName: string; // 화면명
  screenId: string; // 화면ID
  functionGroup: string; // 업무기능
  processName: string; // 업무프로세스
  site: string; // 사이트
  url: string; // 프로그램경로
  isActive: boolean; // 사용여부
  remarks?: string; // 비고
};

export type SearchConditions = {
  functionGroup: string;
  processName: string;
  screenId: string;
  screenName: string;
  site: string;
};

export type TreeNode = {
  id: string;
  code: string;
  programCode?: string | null;
  name: string;
  type?: "FUNCTION" | "PROCESS" | "PROGRAM";
  appType?: string;
  path?: string | null;
  icon?: string | null;
  sortOrder?: number;
  children?: TreeNode[];
};

export type AccessibleMenu = {
  id: string;
  code: string;
  programCode?: string | null;
  name: string;
  type: string;
  appType?: string;
  parentId: string | null;
  path: string | null;
  icon: string | null;
  sortOrder: number;
  functionId?: string | null;
  functionName?: string | null;
  processId?: string | null;
  processName?: string | null;
  programId?: string | null;
};

export type RecentScreenItem = {
  code: string;
  title: string;
  visitedAt: string;
  path?: string | null;
};

export type FavoriteFolder = {
  id: string;
  name: string;
  isOpen?: boolean;
};

export type FavoriteScreenItem = {
  code: string;
  title: string;
  path?: string | null;
  folderId?: string | null;
};



