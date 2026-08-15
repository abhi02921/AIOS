"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { cva } from "class-variance-authority";
import { api } from "@/lib/api/endpoints";
import { useUiStore } from "@/stores/ui-store";

const navItemVariants = cva(
  "flex items-center gap-3 rounded-xl px-3 py-2.5 font-mono text-xs font-medium uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
  {
    variants: {
      active: {
        true: "bg-accent-muted text-accent",
        false:
          "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
      },
    },
  },
);

const mobileNavItemVariants = cva(
  "relative flex flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-1 font-mono text-[10px] font-medium uppercase",
  {
    variants: {
      active: {
        true: "text-accent",
        false: "text-zinc-500",
      },
    },
  },
);

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: Home },
  { href: "/templates", label: "Templates", icon: Layers },
  { href: "/workflows", label: "Workflows", icon: Workflow },
  { href: "/agents", label: "Agents", icon: Bot },
  { href: "/teams", label: "Teams", icon: Users },
  { href: "/runs", label: "Runs", icon: Play },
  { href: "/approvals", label: "Approvals", icon: CheckSquare, badge: true },
  { href: "/tools", label: "Tools", icon: Wrench },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppNav({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  const pendingCount = useUiStore((s) => s.pendingApprovalsCount);
  const setPendingApprovalsCount = useUiStore(
    (s) => s.setPendingApprovalsCount,
  );

  const { data: pendingApprovals } = useQuery({
    queryKey: ["approvals", "pending-count"],
    queryFn: () => api.approvals.list({ status: "pending", limit: 100 }),
    refetchInterval: 30_000,
  });

  useEffect(() => {
    setPendingApprovalsCount(pendingApprovals?.items.length ?? 0);
  }, [pendingApprovals?.items.length, setPendingApprovalsCount]);

  if (mobile) {
    const mobileItems = NAV_ITEMS.filter((item) =>
      ["/", "/workflows", "/runs", "/approvals", "/settings"].includes(
        item.href,
      ),
    );
    return (
      <>
        {mobileItems.map(({ href, label, icon: Icon, badge }) => {
          const active =
            href === "/" ? pathname === "/" : pathname.startsWith(href);
          const showBadge = badge && pendingCount > 0;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              className={mobileNavItemVariants({ active })}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{label.split(" ")[0]}</span>
              {showBadge ? (
                <span className="absolute right-2 top-0 h-2 w-2 rounded-full bg-amber-500" />
              ) : null}
            </Link>
          );
        })}
      </>
    );
  }

  return (
    <nav aria-label="Main navigation" className="flex flex-col gap-1 p-3">
      {NAV_ITEMS.map(({ href, label, icon: Icon, badge }) => {
        const active =
          href === "/" ? pathname === "/" : pathname.startsWith(href);
        const showBadge = badge && pendingCount > 0;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={navItemVariants({ active })}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">{label}</span>
            {showBadge ? (
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-white">
                {pendingCount}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
