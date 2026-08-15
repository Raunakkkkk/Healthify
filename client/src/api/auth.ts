import type { AuthResponse, LoginInput, RegisterInput, UserDto } from "@healthify/shared";
import { api } from "@/lib/api-client";

export const authApi = {
  login: (body: LoginInput) => api.post<AuthResponse>("/auth/login", body),
  register: (body: RegisterInput) => api.post<AuthResponse>("/auth/register", body),
  me: () => api.get<UserDto>("/auth/me"),
};
