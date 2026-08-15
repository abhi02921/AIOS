"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  CheckSquare,
  Home,
  Layers,
  Play,
  Settings,
  Users,
  Wrench,
  Workflow,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { useUiStore } from "@/stores/ui-store";
import { cn } from "@/lib/utils/cn";

const COMMANDS = [
  { href: "/", label: "Dashboard", icon: Home, keywords: "home start" },
  {
    href: "/templates",
    label: "Templates",
    icon: Layers,
    keywords: "gallery sdlc",
  },
  {
    href: "/workflows",
    label: "Workflows",
    icon: Workflow,
    keywords: "builder canvas",
  },
  { href: "/agents", label: "Agents", icon: Bot, keywords: "create bot" },
  {
    href: "/teams",
    label: "Teams",
    icon: Users,
    keywords: "supervisor roster",
  },
  { href: "/runs", label: "Runs", icon: Play, keywords: "history monitor" },
  {
    href: "/approvals",
    label: "Approvals",
    icon: CheckSquare,
    keywords: "hitl pending",
  },
  { href: "/tools", label: "Tools", icon: Wrench, keywords: "catalog api" },
  {
    href: "/settings",
    label: "Settings",
    icon: Settings,
    keywords: "providers config",
  },
];

function CommandPalettePanel({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMANDS;
    return COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q),
    );
  }, [query]);

  const safeActiveIndex = Math.min(
    activeIndex,
    Math.max(filtered.length - 1, 0),
  );

  useEffect(() => {
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const navigate = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="border-b border-zinc-200 p-3 dark:border-zinc-800">
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          placeholder="Search pages…"
          aria-label="Search commands"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIndex((i) => Math.max(i - 1, 0));
            }
            if (e.key === "Enter" && filtered[safeActiveIndex]) {
              e.preventDefault();
              navigate(filtered[safeActiveIndex]!.href);
            }
          }}
        />
      </div>
      <ul className="max-h-72 overflow-y-auto p-2" role="listbox">
        {filtered.length === 0 ? (
          <li className="px-3 py-6 text-center text-sm text-zinc-500">
            No matches
          </li>
        ) : (
          filtered.map((cmd, index) => {
            const Icon = cmd.icon;
            return (
              <li
                key={cmd.href}
                role="option"
                aria-selected={index === safeActiveIndex}
              >
                <Link
                  href={cmd.href}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(cmd.href);
                  }}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm",
                    index === safeActiveIndex
                      ? "bg-accent-muted text-accent"
                      : "hover:bg-zinc-100 dark:hover:bg-zinc-800",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {cmd.label}
                </Link>
              </li>
            );
          })
        )}
      </ul>
      <p className="border-t border-zinc-200 px-3 py-2 text-xs text-zinc-400 dark:border-zinc-800">
        ↑↓ navigate · Enter open · Esc close · ⌘K toggle
      </p>
    </div>
  );
}

export function CommandPalette() {
  const open = useUiStore((s) => s.commandPaletteOpen);
  const paletteKey = useUiStore((s) => s.commandPaletteKey);
  const setOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const openCommandPalette = useUiStore((s) => s.openCommandPalette);

  const close = useCallback(() => setOpen(false), [setOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        if (useUiStore.getState().commandPaletteOpen) close();
        else openCommandPalette();
      }
      if (e.key === "Escape" && useUiStore.getState().commandPaletteOpen) {
        close();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [close, openCommandPalette]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[15vh] backdrop-blur-sm"
      role="presentation"
      onClick={close}
    >
      <CommandPalettePanel key={paletteKey} onClose={close} />
    </div>
  );
}
