import { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { useAuthStore } from "@/store/authStore";
import { useSessionExpiry } from "@/features/useSessionExpiry";
import ErrorBoundary from "@/components/common/ErrorBoundary";
import { Skeleton } from "@/components/ui/skeleton";
import Layout from "@/components/layout/Layout";
import LoginPage from "@/pages/LoginPage";
import SignupPage from "@/pages/SignupPage";
import DashboardPage from "@/pages/DashboardPage";
import MealsPage from "@/pages/MealsPage";
import GoalsPage from "@/pages/GoalsPage";
import ProfilePage from "@/pages/ProfilePage";

/*
  Reports is the only lazily-loaded route, and recharts is why.

  The charting library is about a third of the production bundle, and it is
  needed by exactly one screen that most sessions never open — but a static
  import means every user downloads and parses it before the login form paints.
  Splitting it here takes roughly 300 kB off the initial load.

  The dashboard's sparkline also uses recharts, so this does not remove the
  dependency from the first paint of a signed-in session — it removes it from
  the *login* screen, which is where the cost was least justified.
*/
const ReportsPage = lazy(() => import("@/pages/ReportsPage"));

/**
 * Split from `App` because `useSessionExpiry` needs the router — hooks like
 * `useNavigate` throw outside a `<BrowserRouter>`, so the handler cannot be
 * registered in the component that renders the router itself.
 */
function AppRoutes() {
  useSessionExpiry();

  // Hydration runs before the first render (see main.tsx), so `user` is already
  // correct here. Doing it in an effect instead would render the login screen
  // for one frame on every reload for a signed-in user.
  const user = useAuthStore((s) => s.user);

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/signup" element={user ? <Navigate to="/" replace /> : <SignupPage />} />
      <Route element={<Layout />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/meals" element={<MealsPage />} />
        <Route
          path="/reports"
          element={
            <Suspense
              fallback={
                <div className="grid gap-5 md:grid-cols-2">
                  {[0, 1, 2, 3].map((key) => (
                    <Skeleton key={key} className="h-64 sm:h-80" />
                  ))}
                </div>
              }
            >
              <ReportsPage />
            </Suspense>
          }
        />
        <Route path="/goals" element={<GoalsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppRoutes />
        <Toaster
          position="top-right"
          toastOptions={{
            className: "text-sm !bg-card !text-foreground !border !border-border",
            duration: 3000,
          }}
        />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
