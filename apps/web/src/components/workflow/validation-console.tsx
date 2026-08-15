"use client";

import type { GraphNode, ProblemFieldError } from "@aios/shared";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export function ValidationConsole({
  errors,
  onFocusNode,
  className,
}: {
  errors: ProblemFieldError[];
  onFocusNode?: (nodeId: string) => void;
  className?: string;
}) {
  if (errors.length === 0) {
    return (
      <div
        className={cn(
          "flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200",
          className,
        )}
        role="status"
      >
        Graph validation passed
      </div>
    );
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30",
        className,
      )}
      role="alert"
      aria-live="polite"
    >
      <div className="flex items-center gap-2 border-b border-amber-200 px-4 py-2 dark:border-amber-900">
        <AlertTriangle className="h-4 w-4 text-amber-600" />
        <span className="text-sm font-medium text-amber-900 dark:text-amber-100">
          {errors.length} validation issue{errors.length === 1 ? "" : "s"}
        </span>
      </div>
      <ul className="max-h-32 overflow-y-auto p-2">
        {errors.map((error, i) => (
          <li key={`${error.nodeId}-${error.field}-${i}`}>
            <button
              type="button"
              onClick={() => error.nodeId && onFocusNode?.(error.nodeId)}
              className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-amber-100 dark:hover:bg-amber-900/40"
            >
              {error.nodeId ? (
                <span className="font-mono text-xs text-amber-700 dark:text-amber-300">
                  {error.nodeId}
                </span>
              ) : null}{" "}
              {error.message}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function getNodeErrors(
  errors: ProblemFieldError[],
  nodeId: string,
): ProblemFieldError[] {
  return errors.filter((e) => e.nodeId === nodeId);
}

export function isNodeInvalid(
  errors: ProblemFieldError[],
  node: GraphNode,
): boolean {
  return errors.some((e) => e.nodeId === node.id);
}
