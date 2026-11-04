const loginAttemptsMap = new Map<string, { count: number; lockUntil: number }>();
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 5 * 60 * 1000; // 5분

export function checkLoginLockout(key: string): boolean {
  const entry = loginAttemptsMap.get(key);
  if (!entry) return false;
  if (entry.lockUntil > Date.now()) {
    return true;
  }
  if (entry.lockUntil !== 0 && entry.lockUntil <= Date.now()) {
    loginAttemptsMap.delete(key);
  }
  return false;
}

export function recordLoginFailure(
  key: string,
  maxAttempts: number = MAX_LOGIN_ATTEMPTS,
  lockoutMs: number = LOGIN_LOCKOUT_MS
): boolean {
  const now = Date.now();
  const entry = loginAttemptsMap.get(key) || { count: 0, lockUntil: 0 };
  if (entry.lockUntil > 0 && entry.lockUntil <= now) {
    entry.count = 0;
    entry.lockUntil = 0;
  }
  entry.count += 1;
  if (entry.count >= maxAttempts) {
    entry.lockUntil = now + lockoutMs;
    loginAttemptsMap.set(key, entry);
    return true;
  }
  loginAttemptsMap.set(key, entry);
  return false;
}

export function clearLoginFailures(key: string): void {
  loginAttemptsMap.delete(key);
}

