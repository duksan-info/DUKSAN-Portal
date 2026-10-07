import type { LoginPolicy } from "@/lib/admin-data";

export type PolicyCheckResult = {
  id: string;
  label: string;
  passed: boolean;
  enabled: boolean;
  detail?: string;
};

export type ValidationResult = {
  isValid: boolean;
  errors: string[];
  rules: PolicyCheckResult[];
};

export function checkPasswordPolicy(password: string, policy: LoginPolicy): ValidationResult {
  const rules: PolicyCheckResult[] = [];
  const errors: string[] = [];

  // 1. 최소 자리수 (minLength)
  const minLength = policy.minLength ?? 0;
  if (minLength > 0) {
    const passed = password.length >= minLength;
    rules.push({
      id: "minLength",
      label: `최소 ${minLength}자리 이상`,
      passed,
      enabled: true,
      detail: `현재 ${password.length}자`,
    });
    if (!passed) {
      errors.push(`비밀번호는 최소 ${minLength}자리 이상이어야 합니다.`);
    }
  }

  // 2. 숫자 필수 개수 (requireNumbers)
  const requireNumbers = policy.requireNumbers ?? 0;
  if (requireNumbers > 0) {
    const numberCount = (password.match(/[0-9]/g) || []).length;
    const passed = numberCount >= requireNumbers;
    rules.push({
      id: "requireNumbers",
      label: `숫자 ${requireNumbers}개 이상 포함`,
      passed,
      enabled: true,
      detail: `현재 ${numberCount}개`,
    });
    if (!passed) {
      errors.push(`숫자가 최소 ${requireNumbers}개 이상 포함되어야 합니다.`);
    }
  }

  // 3. 대문자 필수 개수 (requireUppercase)
  const requireUppercase = policy.requireUppercase ?? 0;
  if (requireUppercase > 0) {
    const upperCount = (password.match(/[A-Z]/g) || []).length;
    const passed = upperCount >= requireUppercase;
    rules.push({
      id: "requireUppercase",
      label: `영문 대문자 ${requireUppercase}개 이상 포함`,
      passed,
      enabled: true,
      detail: `현재 ${upperCount}개`,
    });
    if (!passed) {
      errors.push(`영문 대문자가 최소 ${requireUppercase}개 이상 포함되어야 합니다.`);
    }
  }

  // 4. 소문자 필수 개수 (requireLowercase)
  const requireLowercase = policy.requireLowercase ?? 0;
  if (requireLowercase > 0) {
    const lowerCount = (password.match(/[a-z]/g) || []).length;
    const passed = lowerCount >= requireLowercase;
    rules.push({
      id: "requireLowercase",
      label: `영문 소문자 ${requireLowercase}개 이상 포함`,
      passed,
      enabled: true,
      detail: `현재 ${lowerCount}개`,
    });
    if (!passed) {
      errors.push(`영문 소문자가 최소 ${requireLowercase}개 이상 포함되어야 합니다.`);
    }
  }

  // 5. 특수문자 필수 개수 (requireSpecial)
  const requireSpecial = policy.requireSpecial ?? 0;
  if (requireSpecial > 0) {
    // 특수문자: 영문, 숫자, 공백을 제외한 문자
    const specialCount = (password.match(/[^a-zA-Z0-9\s]/g) || []).length;
    const passed = specialCount >= requireSpecial;
    rules.push({
      id: "requireSpecial",
      label: `특수문자 ${requireSpecial}개 이상 포함`,
      passed,
      enabled: true,
      detail: `현재 ${specialCount}개`,
    });
    if (!passed) {
      errors.push(`특수문자가 최소 ${requireSpecial}개 이상 포함되어야 합니다.`);
    }
  }

  // 6. 같은 문자 연속 반복 제한 (preventConsecutive)
  // 예: preventConsecutive가 2이면, 동일 문자가 3개 이상 연속되면 제한 (예: aaa, 111 불가)
  const preventConsecutive = policy.preventConsecutive ?? 0;
  if (preventConsecutive > 0) {
    // limit threshold: consecutive count strictly greater than preventConsecutive
    const limit = preventConsecutive + 1;
    const regex = new RegExp(`(.)\\1{${preventConsecutive},}`);
    const hasViolation = regex.test(password);
    const passed = !hasViolation;

    rules.push({
      id: "preventConsecutive",
      label: `동일 문자 ${limit}회 이상 연속 사용 제한`,
      passed,
      enabled: true,
      detail: passed ? "충족" : `동일 문자 ${limit}회 이상 연속 발견`,
    });
    if (!passed) {
      errors.push(`동일한 문자를 ${limit}회 이상 연속으로 사용할 수 없습니다.`);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    rules,
  };
}
