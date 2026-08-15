"use client";

import type { JsonObject, JsonSchema } from "@aios/shared";
import { MemoryType, ModelProvider } from "@aios/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { PageHeader } from "@/components/layout/app-shell";
import { EntityAvatar } from "@/components/common/entity-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, ErrorState, Skeleton } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { SchemaForm } from "@/components/forms/schema-form";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";
import { samplingForSave, showsMaxTokens, showsTemperature } from "@/lib/models/capabilities";

type AgentFormValues = {
  name: string;
  description?: string;
  instructions: string;
  modelProvider: string;
  modelId: string;
  temperature?: number | null;
  memoryType: string;
  retryMax: number;
  retryBackoffMs: number;
  maxTokens?: number;
  timeoutSeconds?: number;
  tools: Array<{ toolId: string; config: JsonObject }>;
};

export default function AgentEditorPage() {
  const params = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const {
    data: agent,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["agent", params.id],
    queryFn: () => api.agents.get(params.id),
  });

  const { data: providers } = useQuery({
    queryKey: ["providers"],
    queryFn: () => api.providers.list(),
  });

  const { data: tools } = useQuery({
    queryKey: ["tools"],
    queryFn: () => api.tools.list(),
  });

  const { data: connections } = useQuery({
    queryKey: ["connector-connections"],
    queryFn: () => api.connectors.listConnections(),
  });

  const currentVersion = agent?.currentVersion;

  const form = useForm<AgentFormValues>({
    defaultValues: {
      name: "",
      description: "",
      instructions: "",
      modelProvider: ModelProvider.OLLAMA,
      modelId: "llama3.2",
      temperature: 0.7,
      memoryType: MemoryType.SESSION,
      retryMax: 2,
      retryBackoffMs: 1000,
      maxTokens: 4096,
      timeoutSeconds: 120,
      tools: [],
    },
  });

  useEffect(() => {
    if (agent && currentVersion) {
      const tools: AgentFormValues["tools"] = (currentVersion.tools ?? []).map(
        (tool) => ({
          toolId: tool.toolId,
          config: (tool.config ?? {}) as JsonObject,
        }),
      );
      form.reset({
        name: agent.name,
        description: agent.description ?? "",
        instructions:
          currentVersion.instructions || currentVersion.systemPrompt,
        modelProvider: currentVersion.modelProvider,
        modelId: currentVersion.modelId,
        temperature: currentVersion.temperature,
        memoryType: currentVersion.memoryType,
        retryMax: currentVersion.retryMax,
        retryBackoffMs: currentVersion.retryBackoffMs,
        maxTokens: currentVersion.maxTokens ?? 4096,
        timeoutSeconds: currentVersion.timeoutSeconds ?? 120,
        tools,
      });
    }
  }, [agent, currentVersion, form]);

  const saveMutation = useMutation({
    mutationFn: (values: AgentFormValues) => {
      const { name, description, ...versionConfig } = values;
      const selected = providers?.items
        .find((provider) => provider.id === versionConfig.modelProvider)
        ?.models.find((model) => model.id === versionConfig.modelId);
      return Promise.all([
        api.agents.update(params.id, { name, description }),
        api.agents.createVersion(params.id, {
          ...versionConfig,
          ...samplingForSave(selected, versionConfig),
        }),
      ]);
    },
    onSuccess: () => {
      toast({ title: "Agent saved", variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["agent", params.id] });
    },
    onError: (err) =>
      toast({
        title: "Save failed",
        description: formatApiError(err),
        variant: "error",
      }),
  });

  const cloneMutation = useMutation({
    mutationFn: () => api.agents.clone(params.id),
    onSuccess: (cloned) => {
      toast({ title: "Agent cloned", variant: "success" });
      window.location.href = `/agents/${cloned.agentId}`;
    },
  });

  const modelProvider = useWatch({
    control: form.control,
    name: "modelProvider",
  });
  const modelId = useWatch({ control: form.control, name: "modelId" });
  const temperature = useWatch({ control: form.control, name: "temperature" });
  const attachedTools = useWatch({ control: form.control, name: "tools" }) ?? [];
  const selectedProvider = providers?.items.find((p) => p.id === modelProvider);
  const selectedModel = selectedProvider?.models.find(
    (model) => model.id === modelId,
  );
  const showTemperature = showsTemperature(selectedModel);
  const showMaxTokens = showsMaxTokens(selectedModel);

  const connectedConnectorIds = new Set(
    (connections?.items ?? [])
      .filter((row) => row.status === "connected")
      .map((row) => row.connectorId),
  );

  const attachableTools = (tools?.items ?? []).filter((tool) => {
    if (tool.kind !== "mcp") return true;
    return Boolean(
      tool.connectorId && connectedConnectorIds.has(tool.connectorId),
    );
  });

  const toggleTool = (toolId: string, key: string) => {
    const exists = attachedTools.some((tool) => tool.toolId === toolId);
    if (exists) {
      form.setValue(
        "tools",
        attachedTools.filter((tool) => tool.toolId !== toolId),
      );
      return;
    }
    const config: JsonObject =
      key === "json_transform" ? { operation: "stringify" } : {};
    form.setValue("tools", [...attachedTools, { toolId, config }]);
  };

  if (error) {
    return (
      <ErrorState
        message={formatApiError(error)}
        onRetry={() => void refetch()}
      />
    );
  }

  if (isLoading || !agent) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={agent.name}
        description="Configure instructions, model, tools, and retry settings"
        actions={
          <>
            <Link href="/agents">
              <Button variant="secondary">Back</Button>
            </Link>
            <Button variant="secondary" onClick={() => cloneMutation.mutate()}>
              Clone
            </Button>
            <Button
              onClick={() => saveMutation.mutate(form.getValues())}
              disabled={saveMutation.isPending}
            >
              Save version
            </Button>
          </>
        }
      />

      <div className="flex items-center gap-4">
        <EntityAvatar id={agent.id} type="agent" size="lg" />
        <p className="text-sm text-zinc-500">v{agent.versionCount} versions</p>
      </div>

      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate(form.getValues());
        }}
      >
        <Card>
          <CardContent className="space-y-4 pt-5">
            <div>
              <Label htmlFor="name">Name</Label>
              <Input id="name" {...form.register("name", { required: true })} />
            </div>
            <div>
              <Label htmlFor="description">Description</Label>
              <Input id="description" {...form.register("description")} />
            </div>
            <div>
              <Label htmlFor="instructions">Instructions</Label>
              <Textarea
                id="instructions"
                rows={8}
                {...form.register("instructions", { required: true })}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 pt-5">
            <h3 className="font-semibold">Model</h3>
            <div>
              <Label htmlFor="modelProvider">Provider</Label>
              <Select
                id="modelProvider"
                {...form.register("modelProvider")}
                onChange={(e) => {
                  form.setValue("modelProvider", e.target.value);
                  const prov = providers?.items.find(
                    (p) => p.id === e.target.value,
                  );
                  if (prov?.models[0])
                    form.setValue("modelId", prov.models[0].id);
                }}
              >
                {providers?.items.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.configured ? "" : "(not configured)"}
                  </option>
                )) ?? (
                  <>
                    <option value={ModelProvider.OPENAI}>OpenAI</option>
                    <option value={ModelProvider.ANTHROPIC}>Anthropic</option>
                    <option value={ModelProvider.OLLAMA}>Ollama</option>
                  </>
                )}
              </Select>
            </div>
            <div>
              <Label htmlFor="modelId">Model</Label>
              <Select id="modelId" {...form.register("modelId")}>
                {(selectedProvider?.models ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label ?? m.name ?? m.id}
                  </option>
                ))}
                {selectedProvider?.models?.length ? null : (
                  <option value="llama3.2">llama3.2</option>
                )}
              </Select>
            </div>
            {showTemperature ? (
              <div>
                <Label htmlFor="temperature">
                  Temperature ({temperature ?? 0})
                </Label>
                <input
                  id="temperature"
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  className="w-full"
                  {...form.register("temperature", { valueAsNumber: true })}
                />
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 pt-5">
            <h3 className="font-semibold">Advanced</h3>
            <div>
              <Label htmlFor="memoryType">Memory</Label>
              <Select id="memoryType" {...form.register("memoryType")}>
                <option value={MemoryType.NONE}>None</option>
                <option value={MemoryType.SESSION}>Run-scoped session</option>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="retryMax">Retry max</Label>
                <Input
                  id="retryMax"
                  type="number"
                  {...form.register("retryMax", { valueAsNumber: true })}
                />
              </div>
              <div>
                <Label htmlFor="retryBackoffMs">Backoff (ms)</Label>
                <Input
                  id="retryBackoffMs"
                  type="number"
                  {...form.register("retryBackoffMs", { valueAsNumber: true })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              {showMaxTokens ? (
                <div>
                  <Label htmlFor="maxTokens">Max tokens</Label>
                  <Input
                    id="maxTokens"
                    type="number"
                    {...form.register("maxTokens", { valueAsNumber: true })}
                  />
                </div>
              ) : null}
              <div>
                <Label htmlFor="timeoutSeconds">Timeout (s)</Label>
                <Input
                  id="timeoutSeconds"
                  type="number"
                  {...form.register("timeoutSeconds", { valueAsNumber: true })}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {attachableTools.length ? (
          <Card>
            <CardContent className="space-y-4 pt-5">
              <h3 className="font-semibold">Tools</h3>
              <p className="text-sm text-zinc-500">
                Built-ins are always available. MCP tools appear after you
                connect them on the Tools page.
              </p>
              <ul className="space-y-3">
                {attachableTools.map((tool) => {
                  const attached = attachedTools.find(
                    (item) => item.toolId === tool.id,
                  );
                  return (
                    <li key={tool.id} className="space-y-2 text-sm">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(attached)}
                          aria-label={`Attach ${tool.name}`}
                          onChange={() => toggleTool(tool.id, tool.key)}
                        />
                        <span>
                          {tool.name}
                          <span className="ml-2 text-xs text-zinc-500">
                            {tool.kind}
                          </span>
                        </span>
                      </label>
                      {attached && tool.configSchema ? (
                        <SchemaForm
                          schema={tool.configSchema as JsonSchema}
                          value={attached.config}
                          onChange={(config) =>
                            form.setValue(
                              "tools",
                              attachedTools.map((item) =>
                                item.toolId === tool.id
                                  ? { ...item, config: config as JsonObject }
                                  : item,
                              ),
                            )
                          }
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </form>
    </div>
  );
}
