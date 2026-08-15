"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { api } from "@/lib/api/endpoints";
import { setWorkspaceId } from "@/lib/api/client";
import { ToastProvider } from "@/components/ui/toast";

function WorkspaceBootstrap({ children }: { children: ReactNode }) {
  useEffect(() => {
    void api.workspace
      .current()
      .then((ws) => setWorkspaceId(ws.id))
      .catch(() => {
        /* MVP: workspace resolves server-side if header absent */
      });
  }, []);
  return <>{children}</>;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <WorkspaceBootstrap>{children}</WorkspaceBootstrap>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
