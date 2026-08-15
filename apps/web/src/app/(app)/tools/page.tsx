"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/layout/app-shell";
import { EntityAvatar } from "@/components/common/entity-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, ErrorState, Skeleton } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";

export default function ToolsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [customName, setCustomName] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [customToken, setCustomToken] = useState("");
  const [pendingToken, setPendingToken] = useState<Record<string, string>>({});

  const {
    data: connectors,
    isLoading: connectorsLoading,
    error: connectorsError,
    refetch: refetchConnectors,
  } = useQuery({
    queryKey: ["connectors"],
    queryFn: () => api.connectors.list(),
  });

  const { data: connections } = useQuery({
    queryKey: ["connector-connections"],
    queryFn: () => api.connectors.listConnections(),
  });

  const { data: tools, isLoading: toolsLoading } = useQuery({
    queryKey: ["tools"],
    queryFn: () => api.tools.list(),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["connectors"] });
    void queryClient.invalidateQueries({ queryKey: ["connector-connections"] });
    void queryClient.invalidateQueries({ queryKey: ["tools"] });
  };

  const connectMutation = useMutation({
    mutationFn: (input: {
      id: string;
      token?: string;
      mcpUrl?: string;
      displayName?: string;
    }) =>
      api.connectors.connect(input.id, {
        token: input.token,
        mcpUrl: input.mcpUrl,
        displayName: input.displayName,
      }),
    onSuccess: (result) => {
      if (result.authorizeUrl) {
        window.location.href = result.authorizeUrl;
        return;
      }
      toast({ title: "Connector connected", variant: "success" });
      invalidate();
    },
    onError: (err) =>
      toast({
        title: "Connect failed",
        description: formatApiError(err),
        variant: "error",
      }),
  });

  const disconnectMutation = useMutation({
    mutationFn: (id: string) => api.connectors.disconnect(id),
    onSuccess: () => {
      toast({ title: "Disconnected", variant: "success" });
      invalidate();
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const key = `custom_${Date.now()}`;
      const created = await api.connectors.create({
        key,
        name: customName || "Custom MCP",
        mcpUrl: customUrl,
        authType: customToken ? "bearer" : "none",
      });
      return api.connectors.connect(created.id, {
        token: customToken || undefined,
        mcpUrl: customUrl,
        displayName: customName || created.name,
      });
    },
    onSuccess: () => {
      toast({ title: "Custom MCP added", variant: "success" });
      setCustomName("");
      setCustomUrl("");
      setCustomToken("");
      invalidate();
    },
    onError: (err) =>
      toast({
        title: "Add failed",
        description: formatApiError(err),
        variant: "error",
      }),
  });

  if (connectorsError) {
    return (
      <ErrorState
        message={formatApiError(connectorsError)}
        onRetry={() => void refetchConnectors()}
      />
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Tools"
        description="Built-in tools and MCP connectors. Connect GitHub, Slack, or a custom MCP URL."
      />

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Connectors
        </h2>
        {connectorsLoading ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-32" />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {connectors?.items.map((connector) => {
              const connection = connections?.items.find(
                (row) =>
                  row.connectorId === connector.id && row.status === "connected",
              );
              return (
                <Card key={connector.id}>
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex gap-3">
                      <EntityAvatar id={connector.id} type="tool" size="md" />
                      <div>
                        <h3 className="font-semibold">{connector.name}</h3>
                        <p className="text-xs text-zinc-500">
                          {connector.authType}
                          {connection ? " · connected" : ""}
                        </p>
                        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                          {connector.description}
                        </p>
                      </div>
                    </div>
                    {connector.authType === "bearer" && !connection ? (
                      <div className="space-y-2">
                        {!connector.mcpUrl ? (
                          <Input
                            placeholder="https://example.com/mcp"
                            value={pendingToken[`${connector.id}:url`] ?? ""}
                            onChange={(e) =>
                              setPendingToken((current) => ({
                                ...current,
                                [`${connector.id}:url`]: e.target.value,
                              }))
                            }
                          />
                        ) : null}
                        <Input
                          type="password"
                          placeholder="Bearer token (optional)"
                          value={pendingToken[connector.id] ?? ""}
                          onChange={(e) =>
                            setPendingToken((current) => ({
                              ...current,
                              [connector.id]: e.target.value,
                            }))
                          }
                        />
                      </div>
                    ) : null}
                    {connection ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => disconnectMutation.mutate(connection.id)}
                      >
                        Disconnect
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        disabled={connectMutation.isPending}
                        onClick={() =>
                          connectMutation.mutate({
                            id: connector.id,
                            token: pendingToken[connector.id] || undefined,
                            mcpUrl:
                              connector.mcpUrl ??
                              pendingToken[`${connector.id}:url`] ??
                              undefined,
                          })
                        }
                      >
                        Connect
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <section className="max-w-lg space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Add custom MCP
        </h2>
        <div>
          <Label htmlFor="custom-name">Name</Label>
          <Input
            id="custom-name"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="custom-url">MCP URL</Label>
          <Input
            id="custom-url"
            placeholder="https://example.com/mcp"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="custom-token">Bearer token (optional)</Label>
          <Input
            id="custom-token"
            type="password"
            value={customToken}
            onChange={(e) => setCustomToken(e.target.value)}
          />
        </div>
        <Button
          onClick={() => createMutation.mutate()}
          disabled={!customUrl || createMutation.isPending}
        >
          Add server
        </Button>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500">
          Tool catalog
        </h2>
        {toolsLoading ? (
          <Skeleton className="h-24" />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tools?.items.map((tool) => (
              <Card key={tool.id}>
                <CardContent className="flex gap-3 pt-5">
                  <EntityAvatar id={tool.id} type="tool" size="md" />
                  <div>
                    <h3 className="font-semibold">{tool.name}</h3>
                    <p className="text-xs text-zinc-500">{tool.kind}</p>
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                      {tool.description}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
