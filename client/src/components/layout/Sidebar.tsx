import { NavLink } from "react-router-dom";
import { type FC, useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  UtensilsCrossed,
  BarChart3,
  Target,
  UserCircle,
  PanelLeft,
  PanelLeftClose,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const links = [
  { to: "/", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/meals", icon: UtensilsCrossed, label: "Meals" },
  { to: "/reports", icon: BarChart3, label: "Reports" },
  { to: "/goals", icon: Target, label: "Goals" },
  { to: "/profile", icon: UserCircle, label: "Profile" },
];

export interface SidebarProps {
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

const Sidebar: FC<SidebarProps> = ({ mobileOpen, setMobileOpen }) => {
  const [collapsed, setCollapsed] = useState(false);
  const isMobile = useIsMobile();
  const closeRef = useRef<HTMLButtonElement>(null);

  // Collapse is a desktop-only affordance. On mobile the drawer is always full
  // width with labels — a desktop-collapsed state would otherwise open as an
  // icon-only strip.
  const isCollapsed = collapsed && !isMobile;

  /*
    Escape closes the drawer, and focus moves into it when it opens.

    Without the focus move, opening the menu leaves the keyboard behind the
    overlay on the button that opened it — the drawer is visually on top but
    tabbing continues through the page underneath. This is the minimum for a
    modal-style overlay; a full focus trap would need the drawer to be a Radix
    dialog, which is the right fix if it ever gains more than five links.
  */
  useEffect(() => {
    if (!mobileOpen) return undefined;

    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, setMobileOpen]);

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[1px] md:hidden"
          // Presentational: Escape and the close button are the accessible ways
          // out, so exposing this to the keyboard would add a tab stop that
          // announces nothing.
          aria-hidden
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        aria-label="Main navigation"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r bg-card transition-[width,transform] duration-200 md:static md:z-0",
          isCollapsed ? "w-16" : "w-60",
          mobileOpen ? "translate-x-0 shadow-xl" : "-translate-x-full md:translate-x-0",
        )}
      >
        <div
          className={cn(
            "flex h-14 shrink-0 items-center border-b px-3",
            isCollapsed ? "justify-center" : "justify-between",
          )}
        >
          {!isCollapsed && (
            <span className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Menu
            </span>
          )}

          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed((value) => !value)}
            className="hidden h-8 w-8 shrink-0 md:flex"
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!isCollapsed}
          >
            {isCollapsed ? (
              <PanelLeft className="h-4 w-4" aria-hidden />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden />
            )}
          </Button>

          <Button
            ref={closeRef}
            variant="ghost"
            size="icon"
            onClick={() => setMobileOpen(false)}
            className="h-8 w-8 shrink-0 md:hidden"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" aria-hidden />
          </Button>
        </div>

        <nav className={cn("flex-1 space-y-1 overflow-y-auto", isCollapsed ? "px-3 py-3" : "p-3")}>
          {links.map((link) => {
            const item = (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === "/"}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg py-2.5 text-sm font-medium transition-colors",
                    isCollapsed ? "min-w-9 justify-center px-2" : "px-3",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                    isCollapsed && isActive && "bg-primary/15",
                    !isCollapsed && isActive && "shadow-[inset_3px_0_0_hsl(var(--primary))]",
                  )
                }
              >
                <link.icon className="h-5 w-5 shrink-0" aria-hidden />
                {/*
                  Collapsed, the icon is the only visible content — and an icon
                  is not a name. The label stays in the accessibility tree so
                  the link is still announced as "Reports" rather than as an
                  unlabelled graphic. `NavLink` supplies `aria-current="page"`
                  on the active item by itself.
                */}
                <span className={isCollapsed ? "sr-only" : undefined}>{link.label}</span>
              </NavLink>
            );

            if (isCollapsed) {
              return (
                <Tooltip key={link.to}>
                  <TooltipTrigger asChild>{item}</TooltipTrigger>
                  <TooltipContent side="right" sideOffset={8} className="text-sm font-medium">
                    {link.label}
                  </TooltipContent>
                </Tooltip>
              );
            }

            return item;
          })}
        </nav>
      </aside>
    </>
  );
};

export default Sidebar;
