import { useState } from "react";
import { Outlet, Navigate } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { TooltipProvider } from "@/components/ui/tooltip";
import Sidebar from "./Sidebar";
import Header from "./Header";
import ChatFab from "@/components/chat/ChatFab";

export default function Layout() {
  const user = useAuthStore((s) => s.user);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Redirecting before hydration finishes would bounce a signed-in user to the
  // login screen on every full page load.
  if (!isHydrated) return null;
  if (user === null) return <Navigate to="/login" replace />;

  return (
    <TooltipProvider delayDuration={0}>
      <div className="flex h-screen bg-background">
        <Sidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />
        <div className="flex flex-1 flex-col overflow-hidden">
          <Header onMobileMenuToggle={() => setMobileOpen(true)} />
          <main className="flex-1 overflow-y-auto p-4 md:p-6">
            <Outlet />
          </main>
        </div>
        {/* Mounted here, not per page, so a turn survives navigation. */}
        <ChatFab />
      </div>
    </TooltipProvider>
  );
}
