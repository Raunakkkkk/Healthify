import { useState, type ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "@/lib/query-client";

/**
 * The QueryClient is created in state rather than at module scope so that each
 * mounted tree gets its own — module scope would share one cache across every
 * test in a file, letting one test see another's data.
 */
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
