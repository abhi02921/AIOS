import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

const API_BASE_URL = process.env.AIOS_API_URL ?? "http://127.0.0.1:3001/api/v1";
const SDLC_TEMPLATE_ID = "01900000-0000-7000-8000-000000000100";
const JSON_TRANSFORM_TOOL_ID = "01900000-0000-7000-8000-000000000011";
const TERMINAL_STATUSES = new Set(["completed", "failed", "canceled"]);

interface GraphNode {
  type: string;
  properties: {
    agentRef?: { agentId: string };
    teamRef?: { teamId: string };
  };
}

interface AgentVersion {
  role?: string | null;
  goal?: string | null;
  instructions?: string;
  systemPrompt: string;
  temperature: number | null;
  maxTokens: number | null;
  memoryType: string;
  retryMax: number;
  retryBackoffMs: number;
  timeoutSeconds: number | null;
  guardrails: Record<string, unknown>;
  tools: Array<{ toolId: string; config: Record<string, unknown> }>;
}

interface Run {
  id: string;
  status: string;
  traceId: string;
}

interface Approval {
  id: string;
  runId: string;
  status: string;
}

async function api<T>(
  context: APIRequestContext,
  method: string,
  path: string,
  data?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  const response = await context.fetch(`${API_BASE_URL}${path}`, {
    method,
    data,
    headers,
  });
  if (!response.ok()) {
    throw new Error(`${method} ${path} failed: ${await response.text()}`);
  }
  return response.json() as Promise<T>;
}

async function provisionFakeSdlc(context: APIRequestContext): Promise<string> {
  const suffix = Date.now().toString(36);
  const instantiated = await api<{ workflowId: string }>(
    context,
    "POST",
    `/templates/${SDLC_TEMPLATE_ID}/instantiate`,
    { workflowName: `SDLC E2E ${suffix}` },
  );
  const version = await api<{
    graphSpec: { nodes: GraphNode[] };
  }>(context, "GET", `/workflows/${instantiated.workflowId}/versions/1`);

  const agentIds = new Set<string>();
  const teamIds = new Set<string>();
  for (const node of version.graphSpec.nodes) {
    if (node.properties.agentRef?.agentId) {
      agentIds.add(node.properties.agentRef.agentId);
    }
    if (node.properties.teamRef?.teamId) {
      teamIds.add(node.properties.teamRef.teamId);
    }
  }
  for (const teamId of teamIds) {
    const team = await api<{
      members: Array<{ agentId: string }>;
    }>(context, "GET", `/teams/${teamId}`);
    for (const member of team.members) {
      agentIds.add(member.agentId);
    }
  }

  for (const agentId of agentIds) {
    const agent = await api<{ currentVersion: AgentVersion }>(
      context,
      "GET",
      `/agents/${agentId}`,
    );
    const current = agent.currentVersion;
    await api(context, "POST", `/agents/${agentId}/versions`, {
      role: current.role,
      goal: current.goal,
      instructions: current.instructions ?? current.systemPrompt,
      modelProvider: "fake",
      modelId: "fake-1",
      temperature: current.temperature,
      ...(current.maxTokens === null ? {} : { maxTokens: current.maxTokens }),
      memoryType: current.memoryType,
      retryMax: current.retryMax,
      retryBackoffMs: current.retryBackoffMs,
      ...(current.timeoutSeconds === null
        ? {}
        : { timeoutSeconds: current.timeoutSeconds }),
      guardrails: current.guardrails,
      tools: current.tools.map((tool) => ({
        toolId: tool.toolId,
        config:
          tool.toolId === JSON_TRANSFORM_TOOL_ID
            ? { operation: "stringify", ...tool.config }
            : tool.config,
      })),
    });
  }

  return instantiated.workflowId;
}

async function startRun(
  context: APIRequestContext,
  workflowId: string,
  name: string,
  needsRework: boolean,
): Promise<Run> {
  return api<Run>(
    context,
    "POST",
    "/runs",
    {
      workflowId,
      inputs: {
        request: `Playwright ${name} acceptance`,
        needsRework,
      },
    },
    { "Idempotency-Key": `playwright-${name}-${Date.now()}` },
  );
}

async function waitForPendingApproval(
  context: APIRequestContext,
  runId: string,
  priorApprovalId?: string,
): Promise<Approval> {
  let approval: Approval | undefined;
  await expect
    .poll(
      async () => {
        const run = await api<Run>(context, "GET", `/runs/${runId}`);
        if (TERMINAL_STATUSES.has(run.status)) {
          throw new Error(
            `Run ${runId} became ${run.status} before reaching approval`,
          );
        }
        const pending = await api<{ items: Approval[] }>(
          context,
          "GET",
          "/approvals?status=pending&limit=100",
        );
        approval = pending.items.find(
          (item) =>
            item.runId === runId &&
            (!priorApprovalId || item.id !== priorApprovalId),
        );
        return approval?.id ?? "";
      },
      { timeout: 30_000 },
    )
    .not.toBe("");
  if (!approval) {
    throw new Error(`Pending approval for run ${runId} was not found`);
  }
  return approval;
}

async function waitForCompleted(
  context: APIRequestContext,
  runId: string,
): Promise<Run> {
  let run: Run | undefined;
  await expect
    .poll(
      async () => {
        run = await api<Run>(context, "GET", `/runs/${runId}`);
        return run.status;
      },
      { timeout: 30_000 },
    )
    .toBe("completed");
  if (!run) {
    throw new Error(`Run ${runId} was not loaded`);
  }
  return run;
}

async function submitDecision(
  page: Page,
  approval: Approval,
  action: "approve" | "edit" | "reject",
): Promise<void> {
  await page.goto(`/approvals/${approval.id}`);
  await expect(
    page.getByRole("heading", { name: "Approve delivery result" }),
  ).toBeVisible();
  if (action === "edit") {
    await page.getByLabel("releaseNote").fill("Edited in Playwright");
    await page.getByRole("button", { name: "Edit & approve" }).click();
  } else {
    const buttonName = action === "approve" ? "Approve" : "Reject";
    await page.getByRole("button", { name: buttonName, exact: true }).click();
  }
  await expect(page).toHaveURL(new RegExp(`/runs/${approval.runId}$`));
}

test.describe("full workflow journey", () => {
  test.skip(
    process.env.AIOS_E2E_FULL !== "1",
    "Set AIOS_E2E_FULL=1 with the Compose stack running",
  );

  test("runs all nodes and exercises edit, approve, and reject", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const workflowId = await provisionFakeSdlc(request);

    const allNodesRun = await startRun(
      request,
      workflowId,
      "all-nodes-edit",
      true,
    );
    const firstApproval = await waitForPendingApproval(request, allNodesRun.id);
    await page.goto(`/approvals/${firstApproval.id}`);
    await expect(
      page.getByRole("heading", { name: "Approve delivery result" }),
    ).toBeVisible();
    const approvalA11y = await new AxeBuilder({ page }).analyze();
    expect(approvalA11y.violations).toEqual([]);
    await submitDecision(page, firstApproval, "edit");

    const secondApproval = await waitForPendingApproval(
      request,
      allNodesRun.id,
      firstApproval.id,
    );
    await submitDecision(page, secondApproval, "approve");
    const completed = await waitForCompleted(request, allNodesRun.id);
    const steps = await api<{
      items: Array<{ nodeType: string }>;
    }>(request, "GET", `/runs/${allNodesRun.id}/steps?limit=100`);
    expect(new Set(steps.items.map((step) => step.nodeType))).toEqual(
      new Set([
        "trigger",
        "agent",
        "team",
        "parallel",
        "tool",
        "human_approval",
        "decision",
        "loop",
      ]),
    );

    await page.goto(`/runs/${allNodesRun.id}`);
    await expect(page.getByRole("status")).toContainText("Completed");
    await expect(
      page.getByRole("link", { name: /Open trace/ }),
    ).toHaveAttribute(
      "href",
      new RegExp(`/redirects/traces/${completed.traceId}$`),
    );

    const rejectedRun = await startRun(request, workflowId, "reject", false);
    const rejectedApproval = await waitForPendingApproval(
      request,
      rejectedRun.id,
    );
    await submitDecision(page, rejectedApproval, "reject");
    await waitForCompleted(request, rejectedRun.id);
    const rejectedDetail = await api<Approval>(
      request,
      "GET",
      `/approvals/${rejectedApproval.id}`,
    );
    expect(rejectedDetail.status).toBe("rejected");
  });
});
