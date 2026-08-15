import Ajv2020, {
  type ErrorObject,
  type ValidateFunction,
} from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

import conditionSchema from "../schema/condition.schema.json" with { type: "json" };
import graphSpecSchema from "../schema/graph-spec.schema.json" with { type: "json" };
import redisEnvelopeSchema from "../schema/redis-envelope.schema.json" with { type: "json" };
import { NodeType } from "./enums.js";
import { NODE_REGISTRY } from "./node-registry.js";
import type {
  GraphEdge,
  GraphNode,
  GraphSpec,
  ProblemFieldError,
  RunEventEnvelope,
  RunJobEnvelope,
  UUID,
} from "./types.js";

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  strictRequired: false,
  discriminator: true,
});
addFormats(ajv);
ajv.addSchema(conditionSchema);

const validateGraphSchema: ValidateFunction<GraphSpec> =
  ajv.compile<GraphSpec>(graphSpecSchema);
const validateEnvelopeSchema = ajv.compile(redisEnvelopeSchema);

export interface GraphValidationContext {
  agentIds?: ReadonlySet<UUID>;
  teamIds?: ReadonlySet<UUID>;
  toolIds?: ReadonlySet<string>;
}

export interface ValidationResult {
  valid: boolean;
  errors: ProblemFieldError[];
}

function schemaErrors(errors: ErrorObject[] | null | undefined) {
  return (errors ?? []).map<ProblemFieldError>((error) => ({
    field: error.instancePath || error.schemaPath,
    message: error.message ?? "Invalid value",
  }));
}

function addError(
  errors: ProblemFieldError[],
  message: string,
  nodeId?: string,
  field?: string,
) {
  errors.push({
    message,
    ...(nodeId ? { nodeId } : {}),
    ...(field ? { field } : {}),
  });
}

function createAdjacency(nodes: GraphNode[], edges: GraphEdge[]) {
  const adjacency = new Map(nodes.map((node) => [node.id, new Set<string>()]));
  for (const edge of edges) {
    adjacency.get(edge.source)?.add(edge.target);
  }
  return adjacency;
}

function reachableFrom(
  start: string,
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
) {
  const visited = new Set<string>();
  const stack = [start];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current)) continue;
    visited.add(current);
    for (const next of adjacency.get(current) ?? []) stack.push(next);
  }
  return visited;
}

function stronglyConnectedComponents(
  nodeIds: string[],
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
) {
  let index = 0;
  const indices = new Map<string, number>();
  const lowLinks = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];

  const visit = (nodeId: string) => {
    indices.set(nodeId, index);
    lowLinks.set(nodeId, index);
    index += 1;
    stack.push(nodeId);
    onStack.add(nodeId);

    for (const target of adjacency.get(nodeId) ?? []) {
      if (!indices.has(target)) {
        visit(target);
        lowLinks.set(
          nodeId,
          Math.min(lowLinks.get(nodeId)!, lowLinks.get(target)!),
        );
      } else if (onStack.has(target)) {
        lowLinks.set(
          nodeId,
          Math.min(lowLinks.get(nodeId)!, indices.get(target)!),
        );
      }
    }

    if (lowLinks.get(nodeId) === indices.get(nodeId)) {
      const component: string[] = [];
      let member: string | undefined;
      do {
        member = stack.pop();
        if (!member) break;
        onStack.delete(member);
        component.push(member);
      } while (member !== nodeId);
      components.push(component);
    }
  };

  for (const nodeId of nodeIds) {
    if (!indices.has(nodeId)) visit(nodeId);
  }
  return components;
}

export function validateGraphSpec(
  value: unknown,
  context: GraphValidationContext = {},
): ValidationResult {
  if (!validateGraphSchema(value)) {
    return { valid: false, errors: schemaErrors(validateGraphSchema.errors) };
  }

  const spec = value;
  const errors: ProblemFieldError[] = [];
  const nodeById = new Map<string, GraphNode>();
  const edgeIds = new Set<string>();

  for (const node of spec.nodes) {
    if (nodeById.has(node.id)) {
      addError(errors, "Node id must be unique.", node.id, "id");
    }
    nodeById.set(node.id, node);
  }

  for (const edge of spec.edges) {
    if (edgeIds.has(edge.id)) {
      addError(
        errors,
        "Edge id must be unique.",
        undefined,
        `edges.${edge.id}`,
      );
    }
    edgeIds.add(edge.id);

    const source = nodeById.get(edge.source);
    if (!source) {
      addError(
        errors,
        "Edge source does not exist.",
        undefined,
        `edges.${edge.id}.source`,
      );
    }
    if (!nodeById.has(edge.target)) {
      addError(
        errors,
        "Edge target does not exist.",
        undefined,
        `edges.${edge.id}.target`,
      );
    }
    if (source) {
      const handles = NODE_REGISTRY[source.type].outputHandles(source);
      const requestedHandle = edge.sourceHandle ?? "default";
      if (!handles.includes(requestedHandle)) {
        addError(
          errors,
          `Unknown source handle "${requestedHandle}".`,
          source.id,
          "sourceHandle",
        );
      }
    }
  }

  const triggers = spec.nodes.filter((node) => node.type === NodeType.TRIGGER);
  if (triggers.length !== 1) {
    addError(errors, "A workflow must contain exactly one Trigger node.");
  }

  const adjacency = createAdjacency(spec.nodes, spec.edges);
  const reachable = triggers[0]
    ? reachableFrom(triggers[0].id, adjacency)
    : new Set();
  for (const node of spec.nodes) {
    if (!reachable.has(node.id)) {
      addError(errors, "Node is not reachable from the Trigger.", node.id);
    }
  }

  for (const node of spec.nodes) {
    const outgoing = spec.edges.filter((edge) => edge.source === node.id);
    const outgoingHandles = new Set(
      outgoing.map((edge) => edge.sourceHandle ?? "default"),
    );

    if (node.type === NodeType.DECISION) {
      const required = [
        ...node.properties.conditions.map((condition) => condition.id),
        node.properties.defaultHandle,
      ];
      for (const handle of required) {
        if (!outgoingHandles.has(handle)) {
          addError(
            errors,
            `Decision handle "${handle}" is not connected.`,
            node.id,
          );
        }
      }
    }

    if (node.type === NodeType.LOOP) {
      for (const handle of ["iterate", "exit"]) {
        if (!outgoingHandles.has(handle)) {
          addError(
            errors,
            `Loop handle "${handle}" is not connected.`,
            node.id,
          );
        }
      }
    }

    if (node.type === NodeType.HUMAN_APPROVAL) {
      for (const handle of ["approved", "rejected"]) {
        if (!outgoingHandles.has(handle)) {
          addError(
            errors,
            `Approval handle "${handle}" is not connected.`,
            node.id,
          );
        }
      }
    }

    if (node.type === NodeType.PARALLEL) {
      const join = nodeById.get(node.properties.joinNodeId);
      if (!join) {
        addError(
          errors,
          "Parallel joinNodeId does not exist.",
          node.id,
          "joinNodeId",
        );
      }
      for (const branch of node.properties.branches) {
        const edge = outgoing.find(
          (candidate) => candidate.sourceHandle === branch.id,
        );
        if (!edge) {
          addError(
            errors,
            `Parallel branch "${branch.id}" is not connected.`,
            node.id,
          );
          continue;
        }
        if (
          join &&
          !reachableFrom(edge.target, adjacency).has(node.properties.joinNodeId)
        ) {
          addError(
            errors,
            `Parallel branch "${branch.id}" does not converge on the join node.`,
            node.id,
            "joinNodeId",
          );
        }
      }
    }

    if (
      node.type === NodeType.AGENT &&
      context.agentIds &&
      !context.agentIds.has(node.properties.agentRef.agentId)
    ) {
      addError(
        errors,
        "Referenced agent does not exist.",
        node.id,
        "agentRef.agentId",
      );
    }
    if (
      node.type === NodeType.TEAM &&
      context.teamIds &&
      !context.teamIds.has(node.properties.teamRef.teamId)
    ) {
      addError(
        errors,
        "Referenced team does not exist.",
        node.id,
        "teamRef.teamId",
      );
    }
    if (
      node.type === NodeType.TOOL &&
      context.toolIds &&
      !context.toolIds.has(node.properties.toolId)
    ) {
      addError(errors, "Referenced tool does not exist.", node.id, "toolId");
    }
  }

  const components = stronglyConnectedComponents(
    spec.nodes.map((node) => node.id),
    adjacency,
  );
  for (const component of components) {
    const selfCycle =
      component.length === 1 &&
      adjacency.get(component[0]!)?.has(component[0]!);
    if (component.length > 1 || selfCycle) {
      const includesLoop = component.some(
        (nodeId) => nodeById.get(nodeId)?.type === NodeType.LOOP,
      );
      if (!includesLoop) {
        for (const nodeId of component) {
          addError(
            errors,
            "Cycles must pass through a bounded Loop node.",
            nodeId,
          );
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function isRunJobEnvelope(value: unknown): value is RunJobEnvelope {
  return (
    validateEnvelopeSchema(value) &&
    (value as RunJobEnvelope).jobId !== undefined
  );
}

export function isRunEventEnvelope(value: unknown): value is RunEventEnvelope {
  return (
    validateEnvelopeSchema(value) &&
    (value as RunEventEnvelope).eventId !== undefined
  );
}

export { conditionSchema, graphSpecSchema, redisEnvelopeSchema };
