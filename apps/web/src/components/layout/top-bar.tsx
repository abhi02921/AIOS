"use client";

import { Moon, Search, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useQuery } from "@tanstack/react-query";
import { EntityAvatar } from "@/components/common/entity-avatar";
import { Button } from "@/components/ui/button";
import { DEFAULT_WORKSPACE_NAME } from "@/lib/config";
import { api } from "@/lib/api/endpoints";
import { useUiStore } from "@/stores/ui-store";
import { StatusPill } from "@/components/common/status-pill";

export function TopBar() {
  const { theme, setTheme } = useTheme();
  const activeRunStatus = useUiStore((s) => s.activeRunStatus);
  const openCommandPalette = useUiStore((s) => s.openCommandPalette);

  const { data: workspace } = useQuery({
    queryKey: ["workspace"],
    queryFn: () => api.workspace.current(),
  });

  return (
    <header className="flex h-14 items-center justify-between border-b border-border bg-surface/80 px-4 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <span className="font-mono text-lg font-bold tracking-tight text-accent">
          AIOS
        </span>
        <div className="hidden items-center gap-2 sm:flex">
          {workspace ? (
            <EntityAvatar id={workspace.id} type="workspace" size="xs" />
          ) : null}
          <span className="text-sm text-zinc-500">
            {workspace?.name ?? DEFAULT_WORKSPACE_NAME}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {activeRunStatus ? (
          <StatusPill status={activeRunStatus} />
        ) : (
          <span className="hidden text-xs text-zinc-600 sm:inline">
            Run: idle
          </span>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label="Open command palette"
          onClick={() => openCommandPalette()}
        >
          <Search className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          suppressHydrationWarning
        >
          <Sun className="h-4 w-4 dark:hidden" />
          <Moon className="hidden h-4 w-4 dark:block" />
        </Button>
      </div>
    </header>
  );
}
