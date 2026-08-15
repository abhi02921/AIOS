"use client";

import {
  NODE_REGISTRY,
  NodeType,
  type NodeType as NodeTypeValue,
} from "@aios/shared";
import {
  Bot,
  GitBranch,
  Play,
  Repeat2,
  Search,
  ShieldCheck,
  Split,
  Users,
  Wrench,
} from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils/cn";

const ICONS = {
  Play,
  Bot,
  Users,
  GitBranch,
  Repeat2,
  Split,
  ShieldCheck,
  Wrench,
} as const;

const NODE_TYPES = Object.values(NodeType) as NodeTypeValue[];

export function NodePalette({
  onAddNode,
  onDragStart,
}: {
  onAddNode: (type: NodeTypeValue) => void;
  onDragStart: (type: NodeTypeValue, event: React.DragEvent) => void;
}) {
  const [query, setQuery] = useState("");

  const filtered = NODE_TYPES.filter((type) => {
    const def = NODE_REGISTRY[type];
    const q = query.toLowerCase();
    return (
      def.label.toLowerCase().includes(q) ||
      def.description.toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <Input
          placeholder="Search nodes…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-9"
          aria-label="Search node types"
        />
      </div>
      <ul className="flex-1 space-y-2 overflow-y-auto" role="list">
        {filtered.map((type) => {
          const def = NODE_REGISTRY[type];
          const Icon = ICONS[def.icon as keyof typeof ICONS] ?? Bot;
          return (
            <li key={type}>
              <button
                type="button"
                draggable
                onDragStart={(e) => onDragStart(type, e)}
                onClick={() => onAddNode(type)}
                className={cn(
                  "flex w-full items-start gap-3 rounded-xl border border-zinc-200 p-3 text-left transition hover:border-accent hover:bg-accent-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:border-zinc-700",
                )}
                aria-label={`Add ${def.label} node`}
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <div>
                  <p className="text-sm font-medium">{def.label}</p>
                  <p className="text-xs text-zinc-500">{def.description}</p>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-zinc-400">
        Drag onto canvas or click to add. Use keyboard: select canvas then press
        1–8 to add nodes.
      </p>
    </div>
  );
}

export const KEYBOARD_NODE_MAP: Record<string, NodeTypeValue> = {
  "1": NodeType.TRIGGER,
  "2": NodeType.AGENT,
  "3": NodeType.TEAM,
  "4": NodeType.DECISION,
  "5": NodeType.LOOP,
  "6": NodeType.PARALLEL,
  "7": NodeType.HUMAN_APPROVAL,
  "8": NodeType.TOOL,
};
