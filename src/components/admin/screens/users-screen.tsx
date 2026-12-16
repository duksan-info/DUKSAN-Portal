"use client";

import { useEffect, useState, useTransition, useMemo } from "react";
import { 
  ShieldCheck, 
  Layers, 
  RefreshCw, 
  Search, 
  Filter, 
  RotateCcw, 
  X, 
  ChevronLeft, 
  ChevronRight,
  UserCheck,
  UserX
} from "lucide-react";
import { fetchUsersScreenData } from "@/app/actions/admin-screens";
import { InviteUserForm } from "@/app/(admin)/admin/users/invite-form";
import { PermissionModal } from "@/app/(admin)/admin/users/permission-modal";
import { UserManageModal } from "@/app/(admin)/admin/users/user-manage-modal";
import { resetGlobalSheetFilters } from "@/components/ui/sheet-layout";

export function UsersScreen({ refreshKey }: { refreshKey?: number }) {
  const [data, setData] = useState<{
    users: Array<{
      id: string;
      name: string;
      initials: string;
      email: string;
      role: string;
      rawStatus: string;
      status: string;
      lastSeen: string;
      groups: Array<{ id: string; code: string; name: string }>;
    }>;
    allMenus: any[];
    permissionGroups: any[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();

  // 조회 조건 States
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<string>("ALL");
  const [selectedRole, setSelectedRole] = useState<string>("ALL");
  const [employmentFilter, setEmploymentFilter] = useState<"ALL" | "ACTIVE" | "RETIRED">("ALL");

  // 페이지네이션 States
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const loadData = () => {
    startTransition(async () => {
      try {
        const res = await fetchUsersScreenData();
        setData(res);
      } catch (e) {
        console.error("사용자 목록 로드 오류:", e);
      } finally {
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  const users = data?.users || [];
  const allMenus = data?.allMenus || [];
  const permissionGroups = data?.permissionGroups || [];

  // 검색 및 조건 필터링
  const filteredUsers = useMemo(() => {
    return users.filter((user) => {
      // 1. 이름 및 사번/아이디 검색
      if (searchTerm.trim()) {
        const term = searchTerm.trim().toLowerCase();
        const matchesName = user.name.toLowerCase().includes(term);
        const matchesId = (user.email || user.id).toLowerCase().includes(term);
        if (!matchesName && !matchesId) return false;
      }

      // 2. 소속 권한 그룹 필터
      if (selectedGroup !== "ALL") {
        if (selectedGroup === "UNASSIGNED") {
          if (user.groups && user.groups.length > 0) return false;
        } else {
          const hasGroup = user.groups?.some(
            (g) => g.id === selectedGroup || g.code === selectedGroup
          );
          if (!hasGroup) return false;
        }
      }

      // 3. 시스템 역할 필터
      if (selectedRole !== "ALL") {
        if (user.role !== selectedRole) return false;
      }

      // 4. 재직 / 퇴사 상태 구분 필터
      if (employmentFilter === "ACTIVE") {
        if (user.name.includes("퇴사")) return false;
      } else if (employmentFilter === "RETIRED") {
        if (!user.name.includes("퇴사")) return false;
      }

      return true;
    });
  }, [users, searchTerm, selectedGroup, selectedRole, employmentFilter]);

  // 필터 변경 시 첫 페이지로 이동
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedGroup, selectedRole, employmentFilter, pageSize]);

  // 페이지네이션 계산
  const totalItems = filteredUsers.length;
  const totalPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(totalItems / pageSize));
  
  const displayedUsers = useMemo(() => {
    if (pageSize === 0) return filteredUsers;
    const startIndex = (currentPage - 1) * pageSize;
    return filteredUsers.slice(startIndex, startIndex + pageSize);
  }, [filteredUsers, currentPage, pageSize]);

  // 필터 초기화
  const handleResetFilters = () => {
    setSearchTerm("");
    setSelectedGroup("ALL");
    setSelectedRole("ALL");
    setEmploymentFilter("ALL");
    setCurrentPage(1);
    resetGlobalSheetFilters();
  };

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
    selectedGroup !== "ALL" ||
    selectedRole !== "ALL" ||
    employmentFilter !== "ALL"
  );

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[var(--muted)] space-y-3">
        <div className="size-8 rounded-full border-2 border-[var(--brand)] border-t-transparent animate-spin" />
        <p className="text-sm font-medium">사용자 목록을 불러오는 중입니다...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. 상단 타이틀 및 액션 버튼 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-[var(--brand)]">Identity & Access Management</p>
          <h1 className="mt-1 text-3xl font-bold">사용자 계정 관리</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadData}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-semibold rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] transition-colors cursor-pointer"
            title="사용자 목록 새로고침"
          >
            <RefreshCw className={`size-3.5 ${isPending ? "animate-spin text-[var(--brand)]" : ""}`} />
            새로고침
          </button>
          <div className="relative">
            <InviteUserForm />
          </div>
        </div>
      </div>

      {/* 2. 🔍 조회 조건 (Search & Filter Toolbar) */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--line)]/60 pb-3">
          <div className="flex items-center gap-2">
            <Filter className="size-4 text-[var(--brand)]" />
            <h3 className="text-sm font-bold text-gray-900">사용자 상세 조회 조건</h3>
          </div>
          {hasActiveFilters && (
            <button
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-xs text-[var(--brand)] hover:underline font-semibold cursor-pointer"
            >
              <RotateCcw className="size-3" />
              <span>조건 초기화</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 조건 1: 통합 검색어 (이름 / 사번) */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              이름 / 사번 검색
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-gray-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="홍석관, 000303..."
                className="w-full h-9 pl-8 pr-8 text-xs rounded-lg border border-[var(--line)] bg-[var(--background)] focus:outline-none focus:border-[var(--brand)] focus:ring-1 focus:ring-[var(--brand)] transition-colors"
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                  title="검색어 지우기"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          </div>

          {/* 조건 2: 소속 권한 그룹 */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              소속 권한 그룹
            </label>
            <select
              value={selectedGroup}
              onChange={(e) => setSelectedGroup(e.target.value)}
              className="w-full h-9 px-3 text-xs rounded-lg border border-[var(--line)] bg-[var(--background)] focus:outline-none focus:border-[var(--brand)] cursor-pointer transition-colors"
            >
              <option value="ALL">전체 권한 그룹</option>
              <option value="UNASSIGNED">그룹 미지정 계정만</option>
              {permissionGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.code})
                </option>
              ))}
            </select>
          </div>

          {/* 조건 3: 시스템 역할 (ADMIN / USER) */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              시스템 역할 (Role)
            </label>
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              className="w-full h-9 px-3 text-xs rounded-lg border border-[var(--line)] bg-[var(--background)] focus:outline-none focus:border-[var(--brand)] cursor-pointer transition-colors"
            >
              <option value="ALL">전체 역할 (ADMIN + USER)</option>
              <option value="ADMIN">관리자 (ADMIN)</option>
              <option value="USER">일반 사용자 (USER)</option>
            </select>
          </div>

          {/* 조건 4: 재직 상태 구분 */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              재직 상태 구분
            </label>
            <select
              value={employmentFilter}
              onChange={(e) => setEmploymentFilter(e.target.value as any)}
              className="w-full h-9 px-3 text-xs rounded-lg border border-[var(--line)] bg-[var(--background)] focus:outline-none focus:border-[var(--brand)] cursor-pointer transition-colors"
            >
              <option value="ALL">전체 사원 (재직 + 퇴사자)</option>
              <option value="ACTIVE">재직자만 보기 (퇴사자 제외)</option>
              <option value="RETIRED">퇴사자만 보기</option>
            </select>
          </div>
        </div>

        {/* 하단 요약 바 & 페이지 크기 선택 */}
        <div className="pt-2 border-t border-[var(--line)]/40 flex items-center justify-between text-xs text-[var(--muted)] flex-wrap gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span>조회 결과:</span>
            <strong className="text-[var(--brand)] font-bold">{totalItems}명</strong>
            <span>/ 전체 {users.length}명</span>

            {/* 필터 활성화 뱃지들 */}
            {searchTerm && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-medium border border-blue-200">
                검색: {searchTerm}
                <X className="size-3 cursor-pointer" onClick={() => setSearchTerm("")} />
              </span>
            )}
            {selectedGroup !== "ALL" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[11px] font-medium border border-purple-200">
                그룹: {selectedGroup === "UNASSIGNED" ? "미지정" : permissionGroups.find(g => g.id === selectedGroup)?.name || selectedGroup}
                <X className="size-3 cursor-pointer" onClick={() => setSelectedGroup("ALL")} />
              </span>
            )}
            {selectedRole !== "ALL" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 text-[11px] font-medium border border-teal-200">
                역할: {selectedRole}
                <X className="size-3 cursor-pointer" onClick={() => setSelectedRole("ALL")} />
              </span>
            )}
            {employmentFilter !== "ALL" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[11px] font-medium border border-amber-200">
                구분: {employmentFilter === "ACTIVE" ? "재직자" : "퇴사자"}
                <X className="size-3 cursor-pointer" onClick={() => setEmploymentFilter("ALL")} />
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span>페이지당 표시:</span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="h-7 px-2 text-xs rounded border border-[var(--line)] bg-[var(--background)] cursor-pointer"
            >
              <option value={20}>20개</option>
              <option value={25}>25개</option>
              <option value={50}>50개</option>
              <option value={100}>100개</option>
              <option value={0}>전체보기</option>
            </select>
          </div>
        </div>
      </div>

      {/* 3. 사용자 및 권한 현황 테이블 */}
      <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)] overflow-hidden shadow-xs">
        <div className="border-b border-[var(--line)] p-4 flex items-center justify-between bg-[var(--surface-soft)]/50">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-gray-900">사용자 및 권한 그룹 현황</h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[var(--brand)]/10 text-[var(--brand)]">
              {displayedUsers.length}명 표시 중
            </span>
          </div>
          {pageSize > 0 && totalPages > 1 && (
            <span className="text-xs text-[var(--muted)]">
              {currentPage} / {totalPages} 페이지
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] border-collapse text-left text-sm">
            <thead className="bg-[var(--surface-soft)] text-[var(--muted)] text-xs">
              <tr>
                <th className="px-5 py-3 font-semibold">이름</th>
                <th className="px-5 py-3 font-semibold">사번 (UserId)</th>
                <th className="px-5 py-3 font-semibold">역할</th>
                <th className="px-5 py-3 font-semibold">소속 권한 그룹</th>
                <th className="px-5 py-3 font-semibold">상태</th>
                <th className="px-5 py-3 font-semibold">마지막 접속</th>
                <th className="px-5 py-3 text-right font-semibold">작업</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {displayedUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-16 text-center text-gray-400">
                    <div className="flex flex-col items-center justify-center space-y-2">
                      <Search className="size-8 text-gray-300" />
                      <p className="text-sm font-medium text-gray-500">
                        입력하신 조건과 일치하는 사용자가 없습니다.
                      </p>
                      {hasActiveFilters && (
                        <button
                          onClick={handleResetFilters}
                          className="mt-2 px-3 py-1.5 text-xs font-semibold text-[var(--brand)] bg-[var(--brand)]/10 rounded-lg hover:bg-[var(--brand)]/20 transition-colors cursor-pointer"
                        >
                          조회 조건 초기화
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                displayedUsers.map((user) => (
                  <tr key={user.email} className="hover:bg-[var(--background)]/50 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="grid size-8 place-items-center rounded-lg bg-[var(--surface-soft)] text-xs font-bold text-[var(--brand)]">
                          {user.initials}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className={`font-semibold ${user.name.includes("퇴사") ? "text-gray-400 line-through" : "text-gray-900"}`}>
                            {user.name}
                          </span>
                          {user.name.includes("퇴사") && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200">
                              퇴사
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-[var(--muted)] font-medium">
                      {user.email}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        user.role === "ADMIN" 
                          ? "bg-amber-50 text-amber-800 border border-amber-200" 
                          : "bg-teal-50 text-teal-700"
                      }`}>
                        <ShieldCheck className="size-3" aria-hidden />
                        {user.role}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap gap-1 max-w-xs">
                        {user.groups && user.groups.length > 0 ? (
                          user.groups.map((g) => {
                            const isAdminGroup = g.code === "GRP_SYSTEM" || g.code === "GRP_ADMIN" || g.name.includes("시스템/운영") || g.name.includes("관리자");
                            return (
                              <span
                                key={g.id}
                                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold border ${
                                  isAdminGroup
                                    ? "bg-amber-50 text-amber-800 border-amber-300 font-bold"
                                    : "bg-[var(--brand)]/10 text-[var(--brand)] border-[var(--brand)]/20"
                                }`}
                              >
                                <Layers className="size-2.5" />
                                {g.name}
                              </span>
                            );
                          })
                        ) : (
                          <span className="text-xs text-[var(--muted)]">그룹 미지정</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`inline-flex items-center gap-1 text-xs font-medium ${
                        user.name.includes("퇴사") ? "text-gray-400" : "text-emerald-600"
                      }`}>
                        <span className={`size-1.5 rounded-full ${user.name.includes("퇴사") ? "bg-gray-300" : "bg-emerald-500"}`} />
                        {user.name.includes("퇴사") ? "퇴사" : user.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[var(--muted)]">{user.lastSeen}</td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <PermissionModal 
                          userId={user.id} 
                          userName={user.name} 
                          allMenus={allMenus}
                          availableGroups={permissionGroups}
                          initialAssignedGroupIds={user.groups.map(g => g.id)}
                          onSuccess={loadData}
                        />
                        <UserManageModal 
                          userId={user.id} 
                          currentName={user.name} 
                          status={user.rawStatus} 
                          role={user.role}
                          onSuccess={loadData}
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* 4. 하단 페이지네이션 바 */}
        {pageSize > 0 && totalPages > 1 && (
          <div className="border-t border-[var(--line)] px-4 py-3 flex items-center justify-between text-xs text-gray-600 bg-[var(--surface-soft)]/30">
            <div>
              <span>총 <strong>{totalItems}</strong>명 중 <strong>{Math.min((currentPage - 1) * pageSize + 1, totalItems)}</strong> - <strong>{Math.min(currentPage * pageSize, totalItems)}</strong>명</span>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="이전 페이지"
              >
                <ChevronLeft className="size-3.5" />
              </button>

              {/* 페이지 번호 버튼 목록 (최대 5개 노출) */}
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => {
                  if (totalPages <= 7) return true;
                  if (p === 1 || p === totalPages) return true;
                  return Math.abs(p - currentPage) <= 2;
                })
                .map((pageNum, idx, arr) => {
                  const prev = arr[idx - 1];
                  const showEllipsis = prev && pageNum - prev > 1;

                  return (
                    <div key={pageNum} className="flex items-center">
                      {showEllipsis && <span className="px-1 text-gray-400">...</span>}
                      <button
                        onClick={() => setCurrentPage(pageNum)}
                        className={`h-7 min-w-7 px-2 rounded text-xs font-semibold cursor-pointer transition-colors ${
                          currentPage === pageNum
                            ? "bg-[var(--brand)] text-white font-bold"
                            : "border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] text-gray-700"
                        }`}
                      >
                        {pageNum}
                      </button>
                    </div>
                  );
                })}

              <button
                onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-soft)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="다음 페이지"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
