"use client";

import { MemoryType, type JsonObject } from "@aios/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Chat, type ChatMessage } from "@/components/chat";
import { EntityAvatar } from "@/components/common/entity-avatar";
import { PageHeader } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { formatApiError } from "@/lib/api/client";
import {
  api,
  type AgentGenerateDraft,
} from "@/lib/api/endpoints";
import { samplingForSave } from "@/lib/models/capabilities";

const WELCOME: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "What should this agent do? Tell me its job, any tools it needs, and a model preference if you have one.",
};

const STARTERS = [
  "Support triage agent",
  "Research brief writer",
  "SQL analyst",
];

function draftUpdateChip(draft: AgentGenerateDraft): string {
  const fields = [
    draft.name && "Name",
    draft.description && "Description",
    draft.instructions && "Instructions",
    draft.modelId && "Model",
    draft.tools.length ? "Tools" : "",
  ].filter(Boolean);
  return `Updated ${fields.join(", ")}`;
}

type DraftForm = {
  name: string;
  description: string;
  instructions: string;
  modelProvider: string;
  modelId: string;
  temperature?: number | null;
  memoryType: string;
  tools: Array<{ toolId: string; config?: Record<string, unknown> }>;
};

const emptyDraft: DraftForm = {
  name: "",
  description: "",
  instructions: "",
  modelProvider: "",
  modelId: "",
  temperature: null,
  memoryType: MemoryType.SESSION,
  tools: [],
};

export default function NewAgentPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [canCreate, setCanCreate] = useState(false);

  const form = useForm<DraftForm>({ defaultValues: emptyDraft });
  const name = useWatch({ control: form.control, name: "name" }) ?? "";
  const instructions =
    useWatch({ control: form.control, name: "instructions" }) ?? "";
  const modelProvider =
    useWatch({ control: form.control, name: "modelProvider" }) ?? "";
  const modelId = useWatch({ control: form.control, name: "modelId" }) ?? "";
  const attachedTools =
    useWatch({ control: form.control, name: "tools" }) ?? [];

  const { data: providers } = useQuery({
    queryKey: ["providers"],
    queryFn: () => api.providers.list(),
  });

  const { data: tools } = useQuery({
    queryKey: ["tools"],
    queryFn: () => api.tools.list(),
  });

  useEffect(() => {
    const items = providers?.items;
    if (!items?.length) return;

    const currentProvider = form.getValues("modelProvider");
    const matched = items.find((item) => item.id === currentProvider);
    if (matched) {
      const currentModel = form.getValues("modelId");
      if (
        matched.models.some((model) => model.id === currentModel) ||
        !matched.models[0]
      ) {
        return;
      }
      form.setValue("modelId", matched.models[0].id);
      return;
    }

    const next =
      items.find((item) => item.configured && item.models.length > 0) ??
      items.find((item) => item.models.length > 0);
    if (!next?.models[0]) return;
    form.setValue("modelProvider", next.id);
    form.setValue("modelId", next.models[0].id);
  }, [form, providers]);

  const generateMutation = useMutation({
    mutationFn: ({
      history,
      draft,
    }: {
      history: ChatMessage[];
      draft: DraftForm;
    }) =>
      api.agents.generate({
        messages: history
          .filter(
            (message) =>
              message.role === "user" || message.role === "assistant",
          )
          .filter((message) => message.id !== WELCOME.id)
          .map((message) => ({
            role: message.role as "user" | "assistant",
            content: message.content,
          })),
        modelProvider: draft.modelProvider || undefined,
        modelId: draft.modelId || undefined,
        draft: {
          name: draft.name,
          description: draft.description,
          instructions: draft.instructions,
          modelProvider: draft.modelProvider || undefined,
          modelId: draft.modelId || undefined,
          temperature: draft.temperature,
          memoryType: draft.memoryType,
          tools: draft.tools.map((tool) => ({
            toolId: tool.toolId,
            config: (tool.config ?? {}) as JsonObject,
          })),
        },
      }),
    onSuccess: (result) => {
      setMessages((current) => {
        const next: ChatMessage[] = [
          ...current,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: result.message,
          },
        ];
        if (result.draft) {
          next.push({
            id: crypto.randomUUID(),
            role: "system",
            content: draftUpdateChip(result.draft),
          });
        }
        return next;
      });
      if (result.draft) {
        form.reset({
          name: result.draft.name,
          description: result.draft.description ?? "",
          instructions: result.draft.instructions,
          modelProvider: result.draft.modelProvider,
          modelId: result.draft.modelId,
          temperature: result.draft.temperature,
          memoryType: result.draft.memoryType,
          tools: result.draft.tools,
        });
      }
      setCanCreate(result.canCreate);
    },
  });

  const createMutation = useMutation({
    mutationFn: (ready: DraftForm) => {
      const selected = providers?.items
        .find((provider) => provider.id === ready.modelProvider)
        ?.models.find((model) => model.id === ready.modelId);
      return api.agents.create({
        name: ready.name.trim(),
        description: ready.description.trim() || undefined,
        instructions: ready.instructions.trim(),
        modelProvider: ready.modelProvider,
        modelId: ready.modelId,
        ...samplingForSave(selected, ready),
        memoryType: ready.memoryType || MemoryType.SESSION,
        retryMax: 2,
        retryBackoffMs: 1000,
        tools: ready.tools.map((tool) => ({
          toolId: tool.toolId,
          config: (tool.config ?? {}) as JsonObject,
        })),
      });
    },
    onSuccess: (agent) => {
      router.push(`/agents/${agent.id}`);
    },
    onError: (err) =>
      toast({
        title: "Create failed",
        description: formatApiError(err),
        variant: "error",
      }),
  });

  const onSend = (content: string) => {
    const next: ChatMessage[] = [
      ...messages,
      { id: crypto.randomUUID(), role: "user", content },
    ];
    setMessages(next);
    setCanCreate(false);
    generateMutation.mutate({ history: next, draft: form.getValues() });
  };

  const selectedProvider = providers?.items.find((p) => p.id === modelProvider);
  const canSubmit = Boolean(
    name.trim() && instructions.trim() && modelProvider && modelId,
  );
  const toolChips = attachedTools.map((item) => ({
    id: item.toolId,
    name: tools?.items.find((tool) => tool.id === item.toolId)?.name ?? item.toolId,
  }));

  return (
    <div className="flex min-h-[calc(100vh-8rem)] flex-col">
      <PageHeader
        title="New agent"
        description="Talk to the assistant. The form fills in as you go — edit it, then create."
        actions={
          <Link href="/agents">
            <Button variant="secondary">Back</Button>
          </Link>
        }
      />
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card className="min-h-0 overflow-auto">
          <CardContent className="space-y-4 pt-5">
            <div className="flex items-center justify-between gap-3">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-muted">
                Draft
              </p>
              {canCreate ? (
                <p className="text-xs text-accent">Ready to create</p>
              ) : (
                <p className="text-xs text-muted">
                  Describe the agent in the assistant. Fields fill in as you go.
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="draft-name">Name</Label>
              <Input
                id="draft-name"
                {...form.register("name", { required: true })}
              />
            </div>
            <div>
              <Label htmlFor="draft-description">Description</Label>
              <Input id="draft-description" {...form.register("description")} />
            </div>
            <div>
              <Label htmlFor="draft-instructions">Instructions</Label>
              <Textarea
                id="draft-instructions"
                rows={10}
                {...form.register("instructions", { required: true })}
              />
            </div>
            <div>
              <Label htmlFor="draft-provider">Provider</Label>
              <Select
                id="draft-provider"
                {...form.register("modelProvider")}
                onChange={(event) => {
                  form.setValue("modelProvider", event.target.value);
                  const next = providers?.items.find(
                    (item) => item.id === event.target.value,
                  );
                  if (next?.models[0]) {
                    form.setValue("modelId", next.models[0].id);
                  }
                }}
              >
                <option value="">Select a provider</option>
                {providers?.items.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                    {provider.configured ? "" : " (not configured)"}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="draft-model">Model</Label>
              <Select id="draft-model" {...form.register("modelId")}>
                <option value="">Select a model</option>
                {(selectedProvider?.models ?? []).map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.label ?? model.name ?? model.id}
                  </option>
                ))}
              </Select>
            </div>
            {toolChips.length ? (
              <div>
                <p className="mb-2 text-sm font-medium text-muted">Tools</p>
                <ul className="flex flex-wrap gap-2">
                  {toolChips.map((tool) => (
                    <li
                      key={tool.id}
                      className="rounded-full border border-border bg-elevated px-2.5 py-0.5 text-xs"
                    >
                      {tool.name}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <Button
              onClick={() => createMutation.mutate(form.getValues())}
              disabled={!canSubmit || createMutation.isPending}
            >
              Create agent
            </Button>
          </CardContent>
        </Card>
        <Chat
          className="min-h-[24rem] lg:h-full lg:min-h-0"
          messages={messages}
          onSend={onSend}
          isPending={generateMutation.isPending}
          error={
            generateMutation.error
              ? formatApiError(generateMutation.error)
              : null
          }
          placeholder="Describe the agent you need"
          suggestions={STARTERS}
          header={
            <div className="flex items-center gap-3">
              <EntityAvatar id="new-agent-copilot" type="agent" size="sm" />
              <div>
                <p className="text-sm font-medium text-foreground">Copilot</p>
                <p className="text-xs text-muted">Drafting with you</p>
              </div>
            </div>
          }
        />
      </div>
    </div>
  );
}
