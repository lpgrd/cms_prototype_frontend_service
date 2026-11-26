import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

/** What this deployment can do without extra providers (a mail server). */
export interface AuthOptions {
  passwordResetByEmail: boolean;
}

export function useAuthOptions() {
  return useQuery({ queryKey: ["auth-options"], queryFn: () => api.get<AuthOptions>("/auth/options"), staleTime: 5 * 60_000 });
}
