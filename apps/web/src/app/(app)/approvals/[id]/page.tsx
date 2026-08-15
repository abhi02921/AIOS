"use client";

import { ApprovalAction, type JsonObject } from "@aios/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/layout/app-shell";
import { StatusPill } from "@/components/common/status-pill";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, ErrorState, Skeleton } from "@/components/ui/card";
import { SchemaForm } from "@/components/forms/schema-form";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";

export default function ApprovalDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [comment, setComment] = useState("");
  const [editedPayloadOverride, setEditedPayloadOverride] =
    useState<JsonObject | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["approval", params.id],
    queryFn: () => api.approvals.get(params.id),
  });

  const initialEditedPayload = (() => {
    if (
      !data?.editableSchema ||
      !data.presentPayload ||
      typeof data.presentPayload !== "object" ||
      Array.isArray(data.presentPayload)
    ) {
      return {};
    }

    const properties =
      data.editableSchema.properties &&
      typeof data.editableSchema.properties === "object" &&
      !Array.isArray(data.editableSchema.properties)
        ? data.editableSchema.properties
        : {};
    const payload = data.presentPayload as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(properties).flatMap((key) =>
        key in payload ? [[key, payload[key]]] : [],
      ),
    ) as JsonObject;
  })();
  const editedPayload = editedPayloadOverride ?? initialEditedPayload;

  const decideMutation = useMutation({
    mutationFn: (action: ApprovalAction) =>
      api.approvals.decide(params.id, action, {
        comment: comment || undefined,
        editedPayload:
          action === ApprovalAction.EDIT ? editedPayload : undefined,
      }),
    onSuccess: (_, action) => {
      toast({ title: `Decision: ${action}`, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
      if (data?.runId) router.push(`/runs/${data.runId}`);
    },
    onError: (err) =>
      toast({
        title: "Decision failed",
        description: formatApiError(err),
        variant: "error",
      }),
  });

  if (error) {
    return (
      <ErrorState
        message={formatApiError(error)}
        onRetry={() => void refetch()}
      />
    );
  }

  if (isLoading || !data) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader
        title={data.title}
        description={`Run ${data.runId.slice(0, 12)}…`}
        actions={
          <Link href={`/runs/${data.runId}`}>
            <Button variant="secondary">View run</Button>
          </Link>
        }
      />

      <StatusPill status={data.status} />

      <Card>
        <CardContent className="space-y-4 pt-5">
          <div>
            <h2 className="mb-1 font-semibold">Review instructions</h2>
            <p className="whitespace-pre-wrap text-sm text-zinc-600 dark:text-zinc-300">
              {data.instructions}
            </p>
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Payload</h3>
            <pre
              tabIndex={0}
              aria-label="Approval payload"
              className="max-h-48 overflow-auto rounded-xl bg-zinc-100 p-3 font-mono text-xs dark:bg-zinc-800"
            >
              {JSON.stringify(data.presentPayload, null, 2)}
            </pre>
          </div>

          {data.editableSchema ? (
            <div>
              <h3 className="mb-2 font-semibold">Editable fields</h3>
              <SchemaForm
                schema={data.editableSchema}
                value={editedPayload}
                onChange={(value) =>
                  setEditedPayloadOverride(value as JsonObject)
                }
              />
            </div>
          ) : null}

          <div>
            <Label htmlFor="comment">Comment</Label>
            <Textarea
              id="comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
            />
          </div>

          {data.status === "pending" ? (
            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                variant="destructive"
                onClick={() => decideMutation.mutate(ApprovalAction.REJECT)}
                disabled={decideMutation.isPending}
              >
                Reject
              </Button>
              {data.editableSchema ? (
                <Button
                  variant="secondary"
                  onClick={() => decideMutation.mutate(ApprovalAction.EDIT)}
                  disabled={decideMutation.isPending}
                >
                  Edit & approve
                </Button>
              ) : null}
              <Button
                onClick={() => decideMutation.mutate(ApprovalAction.APPROVE)}
                disabled={decideMutation.isPending}
              >
                Approve
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
