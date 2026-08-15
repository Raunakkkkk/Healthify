import { create } from "zustand";
import type { UserDto } from "@healthify/shared";
import { authApi } from "@/api/auth";
import { getAuthToken, setAuthToken } from "@/lib/api-client";

const USER_STORAGE_KEY = "healthify.auth.user";

/**
 * Authentication stays in Zustand deliberately.
 *
 * The entry, goal and chat stores were replaced by TanStack Query because they
 * were caching *server* state by hand. Who is signed in is genuinely client
 * state — it drives routing and is read synchronously during render — so a
 * store is the right tool here rather than a query.
 *
 * The token itself lives in `api-client`, which is the only module that knows
 * how to attach it to a request.
 */
interface AuthState {
  user: UserDto | null;
  isHydrated: boolean;
  hydrate: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

function readStoredUser(): UserDto | null {
  const raw = localStorage.getItem(USER_STORAGE_KEY);
  if (raw === null) return null;

  try {
    return JSON.parse(raw) as UserDto;
  } catch {
    // Corrupt entry: clear it rather than crashing the app on every load.
    localStorage.removeItem(USER_STORAGE_KEY);
    return null;
  }
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isHydrated: false,

  hydrate: () => {
    // Both must be present. A user with no token cannot make requests, and a
    // token with no user leaves the UI unable to render who is signed in — in
    // either case, treat it as signed out.
    const token = getAuthToken();
    const user = readStoredUser();

    if (token === null || user === null) {
      setAuthToken(null);
      localStorage.removeItem(USER_STORAGE_KEY);
      set({ user: null, isHydrated: true });
      return;
    }

    set({ user, isHydrated: true });
  },

  login: async (email, password) => {
    const result = await authApi.login({ email, password });
    setAuthToken(result.token);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(result.user));
    set({ user: result.user });
  },

  register: async (name, email, password) => {
    const result = await authApi.register({ name, email, password });
    setAuthToken(result.token);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(result.user));
    set({ user: result.user });
  },

  logout: () => {
    setAuthToken(null);
    localStorage.removeItem(USER_STORAGE_KEY);
    set({ user: null });
  },
}));
