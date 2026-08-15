"use client";

import type {
  Condition,
  GraphNode,
  JsonObject,
  JsonSchema,
} from "@aios/shared";
import { NodeType } from "@aios/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useState } from "react";
import { ConditionBuilder } from "@/components/forms/condition-builder";
import { SchemaForm } from "@/components/forms/schema-form";
import { Input } from "@/components/ui/input";
import { Label, Select, Switch } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/endpoints";
import { useCanvasStore } from "@/stores/canvas-store";

export function NodeConfigPanel({ node }: { node: GraphNode }) {
  const updateNode = useCanvasStore((s) => s.updateNode);
  const graphSpec = useCanvasStore((s) => s.graphSpec);
  const setGraphSpec = useCanvasStore((s) => s.setGraphSpec);
  const setSelectedNodeId = useCanvasStore((s) => s.setSelectedNodeId);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const { data: agents } = useQuery({
    queryKey: ["agents"],
    queryFn: () => api.agents.list({ limit: 100 }),
    enabled: node.type === NodeType.AGENT,
  });

  const { data: teams } = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.teams.list({ limit: 100 }),
    enabled: node.type === NodeType.TEAM,
  });

  const { data: tools } = useQuery({
    queryKey: ["tools"],
    queryFn: () => api.tools.list(),
    enabled: node.type === NodeType.TOOL,
  });

  const patch = useCallback(
    (updater: (n: GraphNode) => GraphNode) => {
      updateNode(node.id, updater);
    },
    [node.id, updateNode],
  );

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div>
        <Label htmlFor="node-label">Label</Label>
        <Input
          id="node-label"
          value={node.label ?? ""}
          onChange={(e) =>
            patch((n) => ({ ...n, label: e.target.value || undefined }))
          }
        />
      </div>

      {node.type === NodeType.TRIGGER ? (
        <>
          <div>
            <Label htmlFor="trigger-type">Trigger type</Label>
            <Select
              id="trigger-type"
              value={node.properties.triggerType}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.TRIGGER
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          triggerType: e.target.value as "manual" | "api",
                        },
                      }
                    : n,
                )
              }
            >
              <option value="manual">Manual</option>
              <option value="api">API / Public</option>
            </Select>
          </div>
          <fieldset className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
            <legend className="px-1 text-sm font-medium">Input schema</legend>
            <JsonSchemaFieldEditor
              schema={node.properties.inputSchema}
              onChange={(inputSchema) =>
                patch((current) =>
                  current.type === NodeType.TRIGGER
                    ? {
                        ...current,
                        properties: {
                          ...current.properties,
                          inputSchema,
                        },
                      }
                    : current,
                )
              }
            />
            <p className="mt-2 text-xs text-zinc-500">
              Use Advanced JSON for nested objects, arrays, and constraints.
            </p>
          </fieldset>
        </>
      ) : null}

      {node.type === NodeType.AGENT ? (
        <>
          <div>
            <Label htmlFor="agent-ref">Agent</Label>
            <Select
              id="agent-ref"
              value={node.properties.agentRef.agentId}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.AGENT
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          agentRef: {
                            ...n.properties.agentRef,
                            agentId: e.target.value,
                          },
                        },
                      }
                    : n,
                )
              }
            >
              <option value="">Select agent…</option>
              {agents?.items.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
          {node.properties.agentRef.agentId ? (
            <Link
              href={`/agents/${node.properties.agentRef.agentId}`}
              className="accent-link text-xs"
            >
              Edit agent →
            </Link>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="agent-version-mode">Version</Label>
              <Select
                id="agent-version-mode"
                value={
                  node.properties.agentRef.version === "current"
                    ? "current"
                    : "pinned"
                }
                onChange={(event) =>
                  patch((current) =>
                    current.type === NodeType.AGENT
                      ? {
                          ...current,
                          properties: {
                            ...current.properties,
                            agentRef: {
                              ...current.properties.agentRef,
                              version:
                                event.target.value === "current"
                                  ? "current"
                                  : 1,
                            },
                          },
                        }
                      : current,
                  )
                }
              >
                <option value="current">Current at run creation</option>
                <option value="pinned">Pin version</option>
              </Select>
            </div>
            {typeof node.properties.agentRef.version === "number" ? (
              <div>
                <Label htmlFor="agent-version-number">Version number</Label>
                <Input
                  id="agent-version-number"
                  type="number"
                  min={1}
                  value={node.properties.agentRef.version}
                  onChange={(event) =>
                    patch((current) =>
                      current.type === NodeType.AGENT
                        ? {
                            ...current,
                            properties: {
                              ...current.properties,
                              agentRef: {
                                ...current.properties.agentRef,
                                version: Math.max(
                                  1,
                                  Number(event.target.value),
                                ),
                              },
                            },
                          }
                        : current,
                    )
                  }
                />
              </div>
            ) : null}
          </div>
          <div>
            <Label htmlFor="prompt-override">Prompt override</Label>
            <Textarea
              id="prompt-override"
              value={node.properties.promptOverride ?? ""}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.AGENT
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          promptOverride: e.target.value || undefined,
                        },
                      }
                    : n,
                )
              }
              rows={3}
            />
          </div>
          <div>
            <Label htmlFor="output-key">Output key</Label>
            <Input
              id="output-key"
              value={node.properties.outputKey ?? ""}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.AGENT
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          outputKey: e.target.value || undefined,
                        },
                      }
                    : n,
                )
              }
            />
          </div>
        </>
      ) : null}

      {node.type === NodeType.TEAM ? (
        <>
          <div>
            <Label htmlFor="team-ref">Team</Label>
            <Select
              id="team-ref"
              value={node.properties.teamRef.teamId}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.TEAM
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          teamRef: { teamId: e.target.value },
                        },
                      }
                    : n,
                )
              }
            >
              <option value="">Select team…</option>
              {teams?.items.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="team-mode">Mode</Label>
            <Select
              id="team-mode"
              value={node.properties.mode}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.TEAM
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          mode: e.target.value as "sequential" | "dynamic",
                        },
                      }
                    : n,
                )
              }
            >
              <option value="sequential">Sequential</option>
              <option value="dynamic">Dynamic (supervisor)</option>
            </Select>
          </div>
          {node.properties.mode === "dynamic" ? (
            <>
              <div>
                <Label htmlFor="team-supervisor-prompt">
                  Supervisor prompt
                </Label>
                <Textarea
                  id="team-supervisor-prompt"
                  rows={3}
                  value={node.properties.supervisorConfig?.prompt ?? ""}
                  onChange={(event) =>
                    patch((current) =>
                      current.type === NodeType.TEAM
                        ? {
                            ...current,
                            properties: {
                              ...current.properties,
                              supervisorConfig: {
                                ...current.properties.supervisorConfig,
                                prompt: event.target.value || undefined,
                              },
                            },
                          }
                        : current,
                    )
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="team-max-turns">Max turns</Label>
                  <Input
                    id="team-max-turns"
                    type="number"
                    min={1}
                    value={node.properties.supervisorConfig?.maxTurns ?? 10}
                    onChange={(event) =>
                      patch((current) =>
                        current.type === NodeType.TEAM
                          ? {
                              ...current,
                              properties: {
                                ...current.properties,
                                supervisorConfig: {
                                  ...current.properties.supervisorConfig,
                                  maxTurns: Math.max(
                                    1,
                                    Number(event.target.value),
                                  ),
                                },
                              },
                            }
                          : current,
                      )
                    }
                  />
                </div>
                <div>
                  <Label htmlFor="team-retry-max">Retry limit</Label>
                  <Input
                    id="team-retry-max"
                    type="number"
                    min={0}
                    value={node.properties.supervisorConfig?.retryMax ?? 2}
                    onChange={(event) =>
                      patch((current) =>
                        current.type === NodeType.TEAM
                          ? {
                              ...current,
                              properties: {
                                ...current.properties,
                                supervisorConfig: {
                                  ...current.properties.supervisorConfig,
                                  retryMax: Math.max(
                                    0,
                                    Number(event.target.value),
                                  ),
                                },
                              },
                            }
                          : current,
                      )
                    }
                  />
                </div>
              </div>
            </>
          ) : null}
          <div>
            <Label htmlFor="team-output-key">Output key</Label>
            <Input
              id="team-output-key"
              value={node.properties.outputKey ?? ""}
              onChange={(event) =>
                patch((current) =>
                  current.type === NodeType.TEAM
                    ? {
                        ...current,
                        properties: {
                          ...current.properties,
                          outputKey: event.target.value || undefined,
                        },
                      }
                    : current,
                )
              }
            />
          </div>
        </>
      ) : null}

      {node.type === NodeType.DECISION ? (
        <div className="space-y-4">
          {node.properties.conditions.map((cond, idx) => (
            <fieldset
              key={cond.id}
              className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700"
            >
              <legend className="px-1 text-sm font-medium">
                Condition: {cond.label}
              </legend>
              <div className="mb-2 flex gap-2">
                <Input
                  value={cond.label}
                  onChange={(e) =>
                    patch((n) =>
                      n.type === NodeType.DECISION
                        ? {
                            ...n,
                            properties: {
                              ...n.properties,
                              conditions: n.properties.conditions.map((c, i) =>
                                i === idx ? { ...c, label: e.target.value } : c,
                              ),
                            },
                          }
                        : n,
                    )
                  }
                  placeholder="Label"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    patch((current) =>
                      current.type === NodeType.DECISION
                        ? {
                            ...current,
                            properties: {
                              ...current.properties,
                              conditions: current.properties.conditions.filter(
                                (_, index) => index !== idx,
                              ),
                            },
                          }
                        : current,
                    )
                  }
                  aria-label={`Remove ${cond.label} condition`}
                >
                  Remove
                </Button>
              </div>
              <ConditionBuilder
                value={cond.when}
                onChange={(when: Condition) =>
                  patch((n) =>
                    n.type === NodeType.DECISION
                      ? {
                          ...n,
                          properties: {
                            ...n.properties,
                            conditions: n.properties.conditions.map((c, i) =>
                              i === idx ? { ...c, when } : c,
                            ),
                          },
                        }
                      : n,
                  )
                }
              />
            </fieldset>
          ))}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() =>
              patch((n) =>
                n.type === NodeType.DECISION
                  ? {
                      ...n,
                      properties: {
                        ...n.properties,
                        conditions: [
                          ...n.properties.conditions,
                          {
                            id: `cond_${Date.now()}`,
                            label: "New condition",
                            when: {
                              field: "nodes.example",
                              op: "eq",
                              value: true,
                            },
                          },
                        ],
                      },
                    }
                  : n,
              )
            }
          >
            Add condition
          </Button>
          <div>
            <Label htmlFor="default-handle">Default handle</Label>
            <Input
              id="default-handle"
              value={node.properties.defaultHandle}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.DECISION
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          defaultHandle: e.target.value,
                        },
                      }
                    : n,
                )
              }
            />
          </div>
        </div>
      ) : null}

      {node.type === NodeType.LOOP ? (
        <>
          <div>
            <Label htmlFor="loop-mode">Mode</Label>
            <Select
              id="loop-mode"
              value={node.properties.mode}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.LOOP
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          mode: e.target.value as "count" | "while",
                        },
                      }
                    : n,
                )
              }
            >
              <option value="count">Count</option>
              <option value="while">While condition</option>
            </Select>
          </div>
          {node.properties.mode === "count" ? (
            <div>
              <Label htmlFor="loop-count">Count</Label>
              <Input
                id="loop-count"
                type="number"
                value={node.properties.count ?? 3}
                onChange={(e) =>
                  patch((n) =>
                    n.type === NodeType.LOOP
                      ? {
                          ...n,
                          properties: {
                            ...n.properties,
                            count: Number(e.target.value),
                          },
                        }
                      : n,
                  )
                }
              />
            </div>
          ) : (
            <ConditionBuilder
              value={
                node.properties.whileCondition ?? {
                  field: "nodes.example",
                  op: "eq",
                  value: true,
                }
              }
              onChange={(whileCondition: Condition) =>
                patch((n) =>
                  n.type === NodeType.LOOP
                    ? { ...n, properties: { ...n.properties, whileCondition } }
                    : n,
                )
              }
            />
          )}
          <div>
            <Label htmlFor="max-iter">Max iterations</Label>
            <Input
              id="max-iter"
              type="number"
              value={node.properties.maxIterations}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.LOOP
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          maxIterations: Number(e.target.value),
                        },
                      }
                    : n,
                )
              }
            />
          </div>
        </>
      ) : null}

      {node.type === NodeType.PARALLEL ? (
        <>
          {node.properties.branches.map((branch, idx) => (
            <div key={branch.id} className="flex gap-2">
              <Input
                value={branch.label}
                onChange={(e) =>
                  patch((n) =>
                    n.type === NodeType.PARALLEL
                      ? {
                          ...n,
                          properties: {
                            ...n.properties,
                            branches: n.properties.branches.map((b, i) =>
                              i === idx ? { ...b, label: e.target.value } : b,
                            ),
                          },
                        }
                      : n,
                  )
                }
                aria-label={`Branch ${idx + 1} label`}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={node.properties.branches.length <= 2}
                onClick={() =>
                  patch((current) =>
                    current.type === NodeType.PARALLEL
                      ? {
                          ...current,
                          properties: {
                            ...current.properties,
                            branches: current.properties.branches.filter(
                              (_, index) => index !== idx,
                            ),
                          },
                        }
                      : current,
                  )
                }
                aria-label={`Remove ${branch.label} branch`}
              >
                Remove
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              patch((current) =>
                current.type === NodeType.PARALLEL
                  ? {
                      ...current,
                      properties: {
                        ...current.properties,
                        branches: [
                          ...current.properties.branches,
                          {
                            id: `branch_${Date.now()}`,
                            label: `Branch ${current.properties.branches.length + 1}`,
                          },
                        ],
                      },
                    }
                  : current,
              )
            }
          >
            Add branch
          </Button>
          <div>
            <Label htmlFor="join-node">Join node</Label>
            <Select
              id="join-node"
              value={node.properties.joinNodeId}
              onChange={(event) =>
                patch((current) =>
                  current.type === NodeType.PARALLEL
                    ? {
                        ...current,
                        properties: {
                          ...current.properties,
                          joinNodeId: event.target.value,
                        },
                      }
                    : current,
                )
              }
            >
              <option value="">Select join node…</option>
              {graphSpec?.nodes
                .filter(
                  (candidate) =>
                    candidate.id !== node.id &&
                    candidate.type !== NodeType.TRIGGER,
                )
                .map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.label} ({candidate.id})
                  </option>
                ))}
            </Select>
          </div>
        </>
      ) : null}

      {node.type === NodeType.HUMAN_APPROVAL ? (
        <>
          <div>
            <Label htmlFor="approval-title">Title</Label>
            <Input
              id="approval-title"
              value={node.properties.title}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.HUMAN_APPROVAL
                    ? {
                        ...n,
                        properties: { ...n.properties, title: e.target.value },
                      }
                    : n,
                )
              }
            />
          </div>
          <div>
            <Label htmlFor="approval-instructions">Instructions</Label>
            <Textarea
              id="approval-instructions"
              value={node.properties.instructions}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.HUMAN_APPROVAL
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          instructions: e.target.value,
                        },
                      }
                    : n,
                )
              }
            />
          </div>
          <div>
            <Label htmlFor="approval-timeout">Timeout in seconds</Label>
            <Input
              id="approval-timeout"
              type="number"
              min={1}
              placeholder="No timeout"
              value={node.properties.timeoutSeconds ?? ""}
              onChange={(event) =>
                patch((current) =>
                  current.type === NodeType.HUMAN_APPROVAL
                    ? {
                        ...current,
                        properties: {
                          ...current.properties,
                          timeoutSeconds: event.target.value
                            ? Math.max(1, Number(event.target.value))
                            : null,
                        },
                      }
                    : current,
                )
              }
            />
          </div>
          <Switch
            id="approval-editable"
            checked={Boolean(node.properties.editableSchema)}
            onCheckedChange={(checked) =>
              patch((current) =>
                current.type === NodeType.HUMAN_APPROVAL
                  ? {
                      ...current,
                      properties: {
                        ...current.properties,
                        editableSchema: checked
                          ? {
                              type: "object",
                              properties: {},
                              additionalProperties: false,
                            }
                          : undefined,
                      },
                    }
                  : current,
              )
            }
            label="Reviewer may edit payload"
          />
          {node.properties.editableSchema ? (
            <fieldset className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
              <legend className="px-1 text-sm font-medium">
                Editable payload schema
              </legend>
              <JsonSchemaFieldEditor
                schema={node.properties.editableSchema}
                onChange={(editableSchema) =>
                  patch((current) =>
                    current.type === NodeType.HUMAN_APPROVAL
                      ? {
                          ...current,
                          properties: {
                            ...current.properties,
                            editableSchema,
                          },
                        }
                      : current,
                  )
                }
              />
            </fieldset>
          ) : null}
        </>
      ) : null}

      {node.type === NodeType.TOOL ? (
        <>
          <div>
            <Label htmlFor="tool-id">Tool</Label>
            <Select
              id="tool-id"
              value={node.properties.toolId}
              onChange={(e) =>
                patch((n) =>
                  n.type === NodeType.TOOL
                    ? {
                        ...n,
                        properties: {
                          ...n.properties,
                          toolId: e.target.value,
                          config: {},
                        },
                      }
                    : n,
                )
              }
            >
              <option value="">Select tool…</option>
              {tools?.items.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
          {tools?.items.find((tool) => tool.id === node.properties.toolId) ? (
            <fieldset className="rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
              <legend className="px-1 text-sm font-medium">
                Tool configuration
              </legend>
              <SchemaForm
                schema={
                  tools.items.find(
                    (tool) => tool.id === node.properties.toolId,
                  )!.configSchema as JsonSchema
                }
                value={node.properties.config}
                onChange={(config) =>
                  patch((current) =>
                    current.type === NodeType.TOOL
                      ? {
                          ...current,
                          properties: {
                            ...current.properties,
                            config: config as JsonObject,
                          },
                        }
                      : current,
                  )
                }
              />
            </fieldset>
          ) : null}
          <div>
            <Label htmlFor="tool-output-key">Output key</Label>
            <Input
              id="tool-output-key"
              value={node.properties.outputKey ?? ""}
              onChange={(event) =>
                patch((current) =>
                  current.type === NodeType.TOOL
                    ? {
                        ...current,
                        properties: {
                          ...current.properties,
                          outputKey: event.target.value || undefined,
                        },
                      }
                    : current,
                )
              }
            />
          </div>
        </>
      ) : null}

      <div className="border-t border-zinc-200 pt-3 dark:border-zinc-700">
        <Switch
          id="advanced-json"
          checked={showAdvanced}
          onCheckedChange={setShowAdvanced}
          label="Advanced JSON"
        />
        {showAdvanced ? (
          <AdvancedJsonEditor
            key={node.id}
            value={node.properties as unknown as JsonObject}
            onApply={(properties) =>
              patch((current) => ({ ...current, properties }) as GraphNode)
            }
          />
        ) : null}
      </div>

      <Button
        type="button"
        variant="destructive"
        className="w-full"
        disabled={node.type === NodeType.TRIGGER}
        onClick={() => {
          if (!graphSpec || node.type === NodeType.TRIGGER) return;
          setGraphSpec({
            ...graphSpec,
            nodes: graphSpec.nodes.filter((item) => item.id !== node.id),
            edges: graphSpec.edges.filter(
              (edge) => edge.source !== node.id && edge.target !== node.id,
            ),
          });
          setSelectedNodeId(null);
        }}
      >
        Delete node
      </Button>
    </div>
  );
}

const SIMPLE_SCHEMA_TYPES = ["string", "number", "integer", "boolean"] as const;

function JsonSchemaFieldEditor({
  schema,
  onChange,
}: {
  schema: JsonSchema;
  onChange: (schema: JsonSchema) => void;
}) {
  const properties = isRecord(schema.properties) ? schema.properties : {};
  const required = Array.isArray(schema.required)
    ? schema.required.filter((item): item is string => typeof item === "string")
    : [];

  const update = (
    nextProperties: Record<string, unknown>,
    nextRequired = required,
  ) => {
    onChange({
      ...schema,
      type: "object",
      properties: nextProperties,
      required: nextRequired,
      additionalProperties: schema.additionalProperties ?? false,
    });
  };

  return (
    <div className="space-y-3">
      {Object.entries(properties).map(([name, rawProperty], index) => {
        const property = isRecord(rawProperty) ? rawProperty : {};
        const type = SIMPLE_SCHEMA_TYPES.includes(
          property.type as (typeof SIMPLE_SCHEMA_TYPES)[number],
        )
          ? (property.type as (typeof SIMPLE_SCHEMA_TYPES)[number])
          : "string";
        return (
          <div
            key={name}
            className="space-y-2 rounded-lg border border-zinc-200 p-2 dark:border-zinc-700"
          >
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <Input
                defaultValue={name}
                aria-label={`Field ${index + 1} name`}
                onBlur={(event) => {
                  const nextName = event.target.value.trim();
                  if (
                    !nextName ||
                    nextName === name ||
                    Object.hasOwn(properties, nextName)
                  ) {
                    event.target.value = name;
                    return;
                  }
                  const nextProperties = Object.fromEntries(
                    Object.entries(properties).map(([key, value]) =>
                      key === name ? [nextName, value] : [key, value],
                    ),
                  );
                  update(
                    nextProperties,
                    required.map((item) => (item === name ? nextName : item)),
                  );
                }}
              />
              <Select
                value={type}
                aria-label={`${name} type`}
                onChange={(event) =>
                  update({
                    ...properties,
                    [name]: {
                      ...property,
                      type: event.target.value,
                    },
                  })
                }
              >
                {SIMPLE_SCHEMA_TYPES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  const nextProperties = { ...properties };
                  delete nextProperties[name];
                  update(
                    nextProperties,
                    required.filter((item) => item !== name),
                  );
                }}
                aria-label={`Remove ${name} field`}
              >
                Remove
              </Button>
            </div>
            <Input
              value={typeof property.title === "string" ? property.title : ""}
              placeholder="Display label"
              aria-label={`${name} display label`}
              onChange={(event) =>
                update({
                  ...properties,
                  [name]: {
                    ...property,
                    title: event.target.value || undefined,
                    type,
                  },
                })
              }
            />
            <Switch
              id={`schema-required-${name}-${index}`}
              checked={required.includes(name)}
              onCheckedChange={(checked) =>
                update(
                  properties,
                  checked
                    ? [...required, name]
                    : required.filter((item) => item !== name),
                )
              }
              label="Required"
            />
          </div>
        );
      })}
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={() => {
          let suffix = Object.keys(properties).length + 1;
          let name = `field_${suffix}`;
          while (Object.hasOwn(properties, name)) {
            suffix += 1;
            name = `field_${suffix}`;
          }
          update({
            ...properties,
            [name]: {
              type: "string",
              title: `Field ${suffix}`,
            },
          });
        }}
      >
        Add field
      </Button>
    </div>
  );
}

function AdvancedJsonEditor({
  value,
  onApply,
}: {
  value: JsonObject;
  onApply: (value: JsonObject) => void;
}) {
  const formatted = JSON.stringify(value, null, 2);
  const [draft, setDraft] = useState(formatted);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="mt-2 space-y-2">
      <Textarea
        className="font-mono text-xs"
        rows={12}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setError(null);
        }}
        aria-label="Advanced node properties JSON"
      />
      {error ? (
        <p className="text-xs text-rose-600" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => {
            try {
              const parsed = JSON.parse(draft) as unknown;
              if (!isRecord(parsed)) {
                setError("Node properties must be a JSON object.");
                return;
              }
              onApply(parsed as JsonObject);
              setError(null);
            } catch (parseError) {
              setError(
                parseError instanceof Error
                  ? parseError.message
                  : "Invalid JSON.",
              );
            }
          }}
        >
          Apply JSON
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            setDraft(formatted);
            setError(null);
          }}
        >
          Reset
        </Button>
      </div>
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
