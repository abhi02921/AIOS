import type { ProblemDetails, ProblemFieldError } from "@aios/shared";

export class ApiError extends Error {
  readonly status: number;
  readonly problem: ProblemDetails;

  constructor(problem: ProblemDetails) {
    super(problem.detail || problem.title);
    this.name = "ApiError";
    this.status = problem.status;
    this.problem = problem;
  }

  get fieldErrors(): ProblemFieldError[] {
    return this.problem.errors ?? [];
  }

  get nodeErrors(): ProblemFieldError[] {
    return this.fieldErrors.filter((e) => e.nodeId);
  }
}

export async function parseProblemResponse(
  response: Response,
): Promise<ApiError> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/problem+json")) {
    const problem = (await response.json()) as ProblemDetails;
    return new ApiError({
      ...problem,
      status: problem.status ?? response.status,
    });
  }
  let detail = response.statusText;
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) detail = body.message.join(", ");
    else if (body.message) detail = body.message;
  } catch {
    /* ignore */
  }
  return new ApiError({
    type: "https://aios.dev/problems/internal",
    title: "Request failed",
    status: response.status,
    detail,
  });
}
