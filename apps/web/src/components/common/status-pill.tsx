import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
  {
    variants: {
      variant: {
        default: "bg-accent-muted text-accent",
        success:
          "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
        warning:
          "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
        error: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
        info: "bg-accent-muted text-accent",
        muted: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export function Badge({
  className,
  variant = "default",
  children,
}: {
  className?: string;
  variant?: VariantProps<typeof badgeVariants>["variant"];
  children: React.ReactNode;
}) {
  return (
    <span className={cn(badgeVariants({ variant }), className)}>
      {children}
    </span>
  );
}

export function StatusPill({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const normalized = status.toLowerCase();
  const config: Record<
    string,
    {
      variant: "success" | "warning" | "error" | "info" | "muted";
      label: string;
    }
  > = {
    running: { variant: "info", label: "Running" },
    queued: { variant: "muted", label: "Queued" },
    completed: { variant: "success", label: "Completed" },
    succeeded: { variant: "success", label: "Succeeded" },
    failed: { variant: "error", label: "Failed" },
    canceled: { variant: "muted", label: "Canceled" },
    cancelled: { variant: "muted", label: "Canceled" },
    awaiting_approval: { variant: "warning", label: "Awaiting approval" },
    pending: { variant: "warning", label: "Pending" },
    approved: { variant: "success", label: "Approved" },
    rejected: { variant: "error", label: "Rejected" },
    skipped: { variant: "muted", label: "Skipped" },
    halted_budget: { variant: "error", label: "Budget halted" },
  };
  const item = config[normalized] ?? {
    variant: "muted" as const,
    label: status,
  };
  return (
    <Badge variant={item.variant} className={className}>
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full bg-current opacity-70"
      />
      {item.label}
    </Badge>
  );
}
