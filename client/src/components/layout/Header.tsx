import { LogOut, User as UserIcon, Sun, Moon, Salad, Menu } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { useThemeStore } from "@/store/themeStore";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";

interface HeaderProps {
  onMobileMenuToggle?: () => void;
}

export default function Header({ onMobileMenuToggle }: HeaderProps) {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);

  const handleSignOut = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-4 md:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-2">
        {onMobileMenuToggle !== undefined && (
          <Button
            variant="outline"
            size="icon"
            onClick={onMobileMenuToggle}
            className="h-9 w-9 shrink-0 md:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" aria-hidden />
          </Button>
        )}
        <Link
          to="/"
          className="flex min-w-0 items-center gap-2.5 rounded-lg transition-opacity hover:opacity-90"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-emerald-400 text-primary-foreground shadow-sm">
            <Salad className="h-5 w-5" aria-hidden />
          </div>
          {/* The project settled on "Healthify AI" in Phase 0; the header was
              the last place still saying "NutriTrack". */}
          <span className="truncate font-display text-lg font-bold tracking-tight">
            Healthify<span className="text-primary"> AI</span>
          </span>
        </Link>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              className="h-9 w-9 text-muted-foreground hover:text-foreground"
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden />
              ) : (
                <Moon className="h-4 w-4" aria-hidden />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </TooltipContent>
        </Tooltip>

        {/*
          Both of these were bare `<button>` elements with hand-written padding
          and hover classes, and the sign-out one carried a `title` instead of
          an accessible name — a tooltip is not a label. Using `Button` gets the
          focus ring, the disabled handling and the sizing that every other
          control on the page already has.
        */}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => navigate("/profile")}
          className="h-9 gap-2 px-2.5 sm:px-3"
        >
          <UserIcon className="h-4 w-4 text-muted-foreground" aria-hidden />
          <span className="hidden max-w-[10rem] truncate text-sm font-medium sm:inline">
            {user?.name ?? "Account"}
          </span>
          <span className="sr-only sm:hidden">Account</span>
        </Button>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleSignOut}
              className="h-9 w-9 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Sign out</TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
}
