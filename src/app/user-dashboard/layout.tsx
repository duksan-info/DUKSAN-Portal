import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import UserSidebar from "@/components/layout/UserSidebar";
import DashboardHeader from "@/components/layout/DashboardHeader";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "DuksanBI 사용자 대시보드",
};

export default async function UserDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  if (!user || user.role !== "USER") {
    redirect("/user-login");
  }

  return (
    <div className="flex min-h-screen bg-slate-950 text-slate-50 relative">
      <UserSidebar />
      
      {/* 
        We use margin-left to push the content over, but since the sidebar can shrink to 64px (w-16) 
        and the content should just take the remaining space, we can either use pl-16 or dynamically pad.
        Wait, if the sidebar is fixed, we just give the main content a padding-left of 16 (64px) to account for the collapsed state,
        and when expanded, it overlays or pushes. 
        Actually, let's keep it simple: pl-16 is enough because the sidebar is fixed and has w-16 or w-64.
        If it expands, it might overlay, which is standard for many sidebars.
      */}
      <div className="flex-1 flex flex-col pl-16 transition-all duration-300">
        <DashboardHeader userName={user.name} />
        <main className="p-8 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}
