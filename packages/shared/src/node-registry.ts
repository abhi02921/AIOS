import { NodeType, type NodeType as NodeTypeValue } from "./enums.js";
import type { GraphNode } from "./types.js";

export interface NodeTypeDefinition {
  type: NodeTypeValue;
  label: string;
  description: string;
  icon: string;
  outputHandles: (node: GraphNode) => string[];
}

export const NODE_REGISTRY: Record<NodeTypeValue, NodeTypeDefinition> = {
  [NodeType.TRIGGER]: {
    type: NodeType.TRIGGER,
    label: "Trigger",
    description: "Defines workflow inputs and starts a run.",
    icon: "Play",
    outputHandles: () => ["default"],
  },
  [NodeType.AGENT]: {
    type: NodeType.AGENT,
    label: "Agent",
    description: "Runs a versioned AI agent and stores its output.",
    icon: "Bot",
    outputHandles: () => ["default"],
  },
  [NodeType.TEAM]: {
    type: NodeType.TEAM,
    label: "Team / Supervisor",
    description: "Delegates work across an ordered or dynamic team.",
    icon: "Users",
    outputHandles: () => ["default"],
  },
  [NodeType.DECISION]: {
    type: NodeType.DECISION,
    label: "Decision",
    description: "Routes deterministically from structured conditions.",
    icon: "GitBranch",
    outputHandles: (node) =>
      node.type === NodeType.DECISION
        ? [
            ...node.properties.conditions.map((condition) => condition.id),
            node.properties.defaultHandle,
          ]
        : [],
  },
  [NodeType.LOOP]: {
    type: NodeType.LOOP,
    label: "Loop",
    description: "Repeats a bounded branch until its exit condition.",
    icon: "Repeat2",
    outputHandles: () => ["iterate", "exit"],
  },
  [NodeType.PARALLEL]: {
    type: NodeType.PARALLEL,
    label: "Parallel",
    description: "Runs independent branches and joins after all complete.",
    icon: "Split",
    outputHandles: (node) =>
      node.type === NodeType.PARALLEL
        ? node.properties.branches.map((branch) => branch.id)
        : [],
  },
  [NodeType.HUMAN_APPROVAL]: {
    type: NodeType.HUMAN_APPROVAL,
    label: "Human Approval",
    description: "Pauses a checkpointed run for approve, edit, or reject.",
    icon: "ShieldCheck",
    outputHandles: () => ["approved", "rejected"],
  },
  [NodeType.TOOL]: {
    type: NodeType.TOOL,
    label: "Tool / API",
    description: "Invokes a registered, policy-constrained tool.",
    icon: "Wrench",
    outputHandles: () => ["default"],
  },
};
