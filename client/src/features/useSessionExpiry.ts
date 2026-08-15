import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { setUnauthorizedHandler } from "@/lib/api-client";
import { useAuthStore } from "@/store/authStore";

/**
 * Turns a 401 from anywhere in the app into a clean sign-out.
 *
 * Three things have to happen together, and missing any one leaves a mess:
 *
 * - **Clear the auth store**, or the router keeps rendering the app shell for a
 *   session the server has already rejected.
 * - **Clear the query cache**, or the next person to sign in on this browser
 *   sees the previous user's meals for the moment before the refetch lands.
 *   On a shared machine that is a data leak, not a rendering glitch.
 * - **Navigate once**, with the current location, so signing back in returns to
 *   the page they were on rather than dumping them on the dashboard.
 *
 * Registered in an effect rather than at module scope because it needs the
 * router and the query client, and torn down on unmount so a test's handler
 * cannot outlive its tree.
 */
export function useSessionExpiry(): void {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const logout = useAuthStore((state) => state.logout);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      // Already signed out — an in-flight request that resolved after the user
      // pressed sign out. Nothing to announce.
      if (useAuthStore.getState().user === null) return;

      logout();
      queryClient.clear();
      toast.error("Your session expired. Please sign in again.");
      navigate("/login", { replace: true, state: { from: location.pathname } });
    });

    return () => setUnauthorizedHandler(null);
  }, [navigate, location.pathname, queryClient, logout]);
}
