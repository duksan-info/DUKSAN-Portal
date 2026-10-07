"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Briefcase, 
  ChevronRight, 
  ChevronDown, 
  Calculator, 
  LineChart, 
  PiggyBank, 
  Coins, 
  Receipt 
} from "lucide-react";

type Menu = {
  id: string;
  code: string;
  name: string;
  type: string;
  parentId: string | null;
  icon: string | null;
  sortOrder?: number;
  path?: string | null;
};

const IconMap: Record<string, React.ReactNode> = {
  Calculator: <Calculator className="size-4" />,
  LineChart: <LineChart className="size-4" />,
  Coins: <Coins className="size-4" />,
  Receipt: <Receipt className="size-4" />,
  PiggyBank: <PiggyBank className="size-4" />,
};

export function UserSidebar({ menus }: { menus: Menu[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentMenu = searchParams.get("menu");

  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

  const sideMainMenus = menus.filter(m => m.type === "SIDE_MAIN").sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  const sideSubMenus = menus.filter(m => m.type === "SIDE_SUB");

  // Update expanded state based on current menu
  useEffect(() => {
    if (currentMenu) {
      const currentMenuItem = menus.find(m => m.code === currentMenu);
      if (currentMenuItem?.parentId) {
        setExpandedItems(prev => ({ ...prev, [currentMenuItem.parentId!]: true }));
      }
    }
  }, [currentMenu, menus]);

  const toggleItem = (code: string) => {
    setExpandedItems(prev => ({ ...prev, [code]: !prev[code] }));
  };

  const handleMenuClick = (code: string) => {
    const menu = menus.find(m => m.code === code);
    if (menu?.path) {
      router.push(menu.path);
    } else {
      router.push(`/user-dashboard?menu=${code}`);
    }
  };

  return (
    <div className="w-64 h-full bg-[var(--surface)]/90 backdrop-blur-xl border-r border-[var(--line)] flex flex-col shadow-xl">
      <div className="h-16 flex items-center px-6 border-b border-[var(--line)] bg-[var(--surface)]">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-[var(--brand)]/10 text-[var(--brand)]">
            <Briefcase className="size-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[var(--foreground)]">Finance</h2>
            <p className="text-xs text-[var(--muted)]">재무 관리</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-6 px-3 space-y-1">
        {sideMainMenus.map((item) => {
          const children = sideSubMenus.filter(sub => sub.parentId === item.code);
          const hasChildren = children.length > 0;
          const isExpanded = expandedItems[item.code];
          const isActive = currentMenu === item.code;
          const Icon = item.icon ? IconMap[item.icon] || <Briefcase className="size-4" /> : <Briefcase className="size-4" />;

          return (
            <div key={item.code} className="flex flex-col">
              <button
                onClick={() => hasChildren ? toggleItem(item.code) : handleMenuClick(item.code)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-all duration-300 group ${
                  isActive && !hasChildren
                    ? "bg-[var(--brand)]/10 text-[var(--brand)] shadow-sm"
                    : "text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--foreground)]"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className={`${isActive ? "text-[var(--brand)]" : "text-[var(--muted)]"}`}>{Icon}</span>
                  <span className="text-sm font-semibold">{item.name}</span>
                </div>
                {hasChildren && (
                  <span className="text-[var(--muted)]">
                    {isExpanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {hasChildren && isExpanded && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="flex flex-col gap-1 py-2 pl-11 pr-2">
                      {children.map((child) => {
                        const isChildActive = currentMenu === child.code;
                        return (
                          <button
                            key={child.code}
                            onClick={() => handleMenuClick(child.code)}
                            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-all duration-300 ${
                              isChildActive
                                ? "bg-[var(--brand)]/10 text-[var(--brand)] shadow-sm font-medium"
                                : "text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-soft)]"
                            }`}
                          >
                            {isChildActive && (
                              <motion.div
                                layoutId="sidebarChildIndicator"
                                className="w-1.5 h-1.5 rounded-full bg-[var(--brand)]"
                              />
                            )}
                            {child.name}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </div>
  );
}
