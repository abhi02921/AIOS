import { describe, expect, it } from "vitest";
import { ApiError, parseProblemResponse } from "@/lib/api/errors";

describe("ApiError", () => {
  it("extracts node errors from problem details", () => {
    const error = new ApiError({
      type: "https://aios.dev/problems/graph-validation",
      title: "Graph validation failed",
      status: 422,
      detail: "Invalid graph",
      errors: [
        { nodeId: "n1", field: "properties.agentRef", message: "Required" },
        { field: "name", message: "Too short" },
      ],
    });
    expect(error.nodeErrors).toHaveLength(1);
    expect(error.nodeErrors[0]?.nodeId).toBe("n1");
    expect(error.fieldErrors).toHaveLength(2);
  });
});

describe("parseProblemResponse", () => {
  it("parses RFC7807 problem+json responses", async () => {
    const response = new Response(
      JSON.stringify({
        type: "https://aios.dev/problems/not-found",
        title: "Not found",
        status: 404,
        detail: "Workflow missing",
      }),
      {
        status: 404,
        headers: { "content-type": "application/problem+json" },
      },
    );
    const error = await parseProblemResponse(response);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(404);
    expect(error.message).toBe("Workflow missing");
  });
});
