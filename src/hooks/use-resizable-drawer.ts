"use client";

import { useState, useEffect, useRef, useCallback } from "react";

interface ResizableDrawerOptions {
  storageKey: string;
  defaultWidth?: number;
  minWidth?: number;
  maxWidth?: number;
}

/**
 * 사이드바 드로어의 마우스 드래그 너비 조절 및 로컬 스토리지 동기화 공통 훅
 */
export function useResizableDrawer({
  storageKey,
  defaultWidth = 340,
  minWidth = 280,
  maxWidth = 650,
}: ResizableDrawerOptions) {
  const [drawerWidth, setDrawerWidth] = useState<number>(defaultWidth);
  const [isResizing, setIsResizing] = useState(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(defaultWidth);

  // 로컬 스토리지에서 저장된 너비 불러오기
  useEffect(() => {
    try {
      const savedWidth = localStorage.getItem(storageKey);
      if (savedWidth) {
        const num = parseInt(savedWidth, 10);
        if (!isNaN(num) && num >= minWidth && num <= maxWidth) {
          setDrawerWidth(num);
        } else if (!isNaN(num) && num < minWidth) {
          setDrawerWidth(minWidth);
        }
      }
    } catch {}
  }, [storageKey, minWidth, maxWidth]);

  // 마우스 리사이즈 시작 핸들러
  const handleMouseDownResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsResizing(true);
      startXRef.current = e.clientX;
      startWidthRef.current = drawerWidth;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    },
    [drawerWidth]
  );

  // 전역 마우스 이동 및 마우스 업 감지
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const deltaX = e.clientX - startXRef.current;
      const newWidth = Math.min(Math.max(startWidthRef.current + deltaX, minWidth), maxWidth);
      setDrawerWidth(newWidth);
    };

    const handleMouseUp = () => {
      if (isResizing) {
        setIsResizing(false);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
        try {
          localStorage.setItem(storageKey, String(drawerWidth));
        } catch {}
      }
    };

    if (isResizing) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    }
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isResizing, drawerWidth, storageKey, minWidth, maxWidth]);

  return {
    drawerWidth,
    setDrawerWidth,
    isResizing,
    handleMouseDownResize,
  };
}
