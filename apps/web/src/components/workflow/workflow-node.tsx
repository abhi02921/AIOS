"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  Bot,
  GitBranch,
  Play,
  Repeat2,
  ShieldCheck,
  Split,
  Users,
  Wrench,
} from "lucide-react";
import { NODE_REGISTRY, NodeType, type GraphNode } from "@aios/shared";
import { EntityAvatar } from "@/components/common/entity-avatar";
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

const TYPE_COLORS: Record<string, string> = {
  trigger: "border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40",
  agent: "border-accent bg-accent-muted",
  team: "border-teal-400 bg-teal-50 dark:bg-teal-950/40",
  decision: "border-amber-400 bg-amber-50 dark:bg-amber-950/40",
  loop: "border-cyan-400 bg-cyan-50 dark:bg-cyan-950/40",
  parallel: "border-fuchsia-400 bg-fuchsia-50 dark:bg-fuchsia-950/40",
  human_approval: "border-orange-400 bg-orange-50 dark:bg-orange-950/40",
  tool: "border-zinc-400 bg-zinc-50 dark:bg-zinc-900/40",
};

const SOURCE_HANDLE_TOP = [
  ["!top-1/2"],
  ["!top-1/3", "!top-2/3"],
  ["!top-1/4", "!top-1/2", "!top-3/4"],
  ["!top-1/5", "!top-2/5", "!top-3/5", "!top-4/5"],
] as const;

export interface WorkflowNodeData {
  graphNode: GraphNode;
  status?: string;
  invalid?: boolean;
  selected?: boolean;
  agentName?: string;
  teamName?: string;
}

export function WorkflowNodeComponent({ data, selected }: NodeProps) {
  const nodeData = data as unknown as WorkflowNodeData;
  const node = nodeData.graphNode;
  const def = NODE_REGISTRY[node.type];
  const Icon = ICONS[def.icon as keyof typeof ICONS] ?? Bot;
  const handles = def.outputHandles(node);
  const label = node.label ?? def.label;
  const status = nodeData.status;
  const isRunning = status === "running";

  const refId =
    node.type === NodeType.AGENT
      ? node.properties.agentRef.agentId
      : node.type === NodeType.TEAM
        ? node.properties.teamRef.teamId
        : node.id;

  const avatarType =
    node.type === NodeType.AGENT
      ? "agent"
      : node.type === NodeType.TEAM
        ? "team"
        : "workflow";

  return (
    <div
      className={cn(
        "min-w-[180px] rounded-2xl border-2 px-3 py-2 shadow-sm transition-shadow",
        TYPE_COLORS[node.type],
        selected && "ring-2 ring-accent ring-offset-2 ring-offset-background",
        nodeData.invalid && "border-rose-500",
        isRunning && "motion-safe:animate-pulse",
      )}
      role="group"
      aria-label={`${label} node`}
    >
      <Handle type="target" position={Position.Left} className="!bg-zinc-400" />

      <div className="flex items-center gap-2">
        {node.type === NodeType.AGENT || node.type === NodeType.TEAM ? (
          refId ? (
            <EntityAvatar id={refId} type={avatarType} size="xs" />
          ) : (
            <Icon className="h-5 w-5" aria-hidden="true" />
          )
        ) : (
          <Icon className="h-5 w-5" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{label}</p>
          <p className="truncate text-xs text-zinc-500">{def.label}</p>
        </div>
        {status ? <span className="sr-only">Status: {status}</span> : null}
      </div>

      {handles.map((handleId, index) => {
        const total = handles.length;
        const topClass =
          SOURCE_HANDLE_TOP[total - 1]?.[index] ?? "!top-1/2";
        return (
          <Handle
            key={handleId}
            id={handleId}
            type="source"
            position={Position.Right}
            className={cn("!bg-accent", topClass)}
            aria-label={`${handleId} output`}
          />
        );
      })}

      {handles.length > 1 ? (
        <div className="mt-1 space-y-0.5">
          {handles.map((h) => (
            <p key={h} className="text-[10px] text-zinc-500">
              → {h}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export const workflowNodeTypes = {
  trigger: WorkflowNodeComponent,
  agent: WorkflowNodeComponent,
  team: WorkflowNodeComponent,
  decision: WorkflowNodeComponent,
  loop: WorkflowNodeComponent,
  parallel: WorkflowNodeComponent,
  human_approval: WorkflowNodeComponent,
  tool: WorkflowNodeComponent,
};
