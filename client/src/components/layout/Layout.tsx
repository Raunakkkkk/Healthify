import { useState } from "react";
import { Outlet, Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { TooltipProvider } from "@/components/ui/tooltip";
import Sidebar from "./Sidebar";
import Header from "./Header";
import ChatFab from "@/components/chat/ChatFab";

export default function Layout() {
  const user = useAuthStore((s) => s.user);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  // Redirecting before hydration finishes would bounce a signed-in user to the
  // login screen on every full page load.
  if (!isHydrated) return null;
  if (user === null) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  return (
    <TooltipProvider delayDuration={0}>
      {/*
        The first thing in the tab order, visible only once focused: a keyboard
        user would otherwise tab through the entire sidebar on every navigation
        before reaching the content they came for.
      */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
      >
        Skip to main content
      </a>

      {/*
        `h-dvh`, not `h-screen`. `100vh` on mobile Safari and Chrome measures the
        viewport *without* the browser chrome, so a full-height flex column runs
        under the address bar and the last row of content is unreachable.
      */}
      <div className="flex h-dvh bg-background">
        {/* Every link inside the drawer closes it on click, so the drawer
            cannot survive a navigation it caused — no route-change effect
            needed, and none of the cascading renders one would trigger. */}
        <Sidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Header onMobileMenuToggle={() => setMobileOpen(true)} />
          <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
            {/* Caps the line length on wide monitors. Without it a 2560px
                display stretches the four stat tiles to a metre apart. */}
            <div className="mx-auto w-full max-w-7xl">
              <Outlet />
            </div>
          </main>
        </div>
        {/* Mounted here, not per page, so a turn survives navigation. */}
        <ChatFab />
      </div>
    </TooltipProvider>
  );
}
