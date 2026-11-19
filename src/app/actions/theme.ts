"use server";

import { getPrisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { ThemeConfig, DEFAULT_THEME } from "@/lib/theme";

export async function getThemeConfig(): Promise<ThemeConfig> {
  try {
    const user = (await getCurrentUser("USER")) || (await getCurrentUser("ADMIN")) || (await getCurrentUser());
    const db = getPrisma(user?.database ?? "default");
    
    // 1. 유저 개인 테마 확인
    if (user) {
      const userSetting = await db.systemSetting.findUnique({
        where: { key: `USER_THEME_${user.id}` },
      });
      if (userSetting?.value) {
        return JSON.parse(userSetting.value) as ThemeConfig;
      }
    }
    
    // 2. 글로벌 테마 확인 (없으면 DEFAULT_THEME 리턴)
    const setting = await db.systemSetting.findUnique({
      where: { key: "THEME_CONFIG" },
    });
    
    if (setting?.value) {
      return JSON.parse(setting.value) as ThemeConfig;
    }
  } catch (error) {
    console.warn("[Theme] Database unavailable, falling back to DEFAULT_THEME");
  }
  return DEFAULT_THEME;
}

export async function saveThemeConfig(config: ThemeConfig) {
  try {
    const user = (await getCurrentUser("ADMIN")) || (await getCurrentUser());
    if (!user || user.role === "USER") {
      return { success: false, error: "관리자 권한이 필요합니다." };
    }
    
    const db = getPrisma(user.database ?? "default");
    
    await db.systemSetting.upsert({
      where: { key: "THEME_CONFIG" },
      update: { value: JSON.stringify(config) },
      create: { key: "THEME_CONFIG", value: JSON.stringify(config) },
    });
    
    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to save theme config:", error);
    return { success: false, error: "테마 저장 실패" };
  }
}

export async function savePersonalThemeConfig(config: ThemeConfig) {
  try {
    const user = (await getCurrentUser("USER")) || (await getCurrentUser("ADMIN")) || (await getCurrentUser());
    if (!user) {
      return { success: false, error: "로그인이 필요합니다." };
    }
    
    const db = getPrisma(user.database ?? "default");
    const key = `USER_THEME_${user.id}`;
    
    await db.systemSetting.upsert({
      where: { key },
      update: { value: JSON.stringify(config) },
      create: { key, value: JSON.stringify(config) },
    });
    
    revalidatePath("/", "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to save personal theme config:", error);
    return { success: false, error: "테마 저장 실패" };
  }
}

export async function getPersonalUiItemSettings(): Promise<Record<string, unknown> | null> {
  try {
    const user =
      (await getCurrentUser("USER")) ||
      (await getCurrentUser("ADMIN")) ||
      (await getCurrentUser());
    if (!user) return null;

    const db = getPrisma(user.database ?? "default");
    const setting = await db.systemSetting.findUnique({
      where: { key: `USER_UI_SETTINGS_${user.id}` },
    });
    if (setting?.value) {
      return JSON.parse(setting.value) as Record<string, unknown>;
    }
  } catch (error) {
    console.warn("[Theme] Failed to load personal UI settings:", error);
  }
  return null;
}

export async function savePersonalUiItemSettings(settings: Record<string, unknown>) {
  try {
    const user =
      (await getCurrentUser("USER")) ||
      (await getCurrentUser("ADMIN")) ||
      (await getCurrentUser());
    if (!user) {
      return { success: false, error: "로그인이 필요합니다." };
    }

    const db = getPrisma(user.database ?? "default");
    const key = `USER_UI_SETTINGS_${user.id}`;

    await db.systemSetting.upsert({
      where: { key },
      update: { value: JSON.stringify(settings) },
      create: { key, value: JSON.stringify(settings) },
    });

    return { success: true };
  } catch (error) {
    console.error("Failed to save personal UI settings:", error);
    return { success: false, error: "화면 항목 설정 저장 실패" };
  }
}
