import type { ProblemDetails } from "@aios/shared";
import { API_BASE_URL } from "@/lib/config";
import { ApiError, parseProblemResponse } from "@/lib/api/errors";

export interface RequestOptions {
  method?: string;
  body?: unknown;
  idempotencyKey?: string;
  workspaceId?: string;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

let cachedWorkspaceId: string | null = null;

export function setWorkspaceId(id: string) {
  cachedWorkspaceId = id;
}

export function getWorkspaceId(): string | null {
  return cachedWorkspaceId;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    method = "GET",
    body,
    idempotencyKey,
    workspaceId,
    signal,
    headers = {},
  } = options;

  const requestHeaders: Record<string, string> = {
    Accept: "application/json",
    ...headers,
  };

  if (body !== undefined) {
    requestHeaders["Content-Type"] = "application/json";
  }

  const wsId = workspaceId ?? cachedWorkspaceId;
  if (wsId) {
    requestHeaders["X-Workspace-Id"] = wsId;
  }

  if (idempotencyKey) {
    requestHeaders["Idempotency-Key"] = idempotencyKey;
  }

  const url = path.startsWith("http")
    ? path
    : `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;

  const response = await fetch(url, {
    method,
    headers: requestHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
    cache: "no-store",
  });

  if (!response.ok) {
    throw await parseProblemResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function formatApiError(error: unknown): string {
  if (isApiError(error)) return error.message;
  if (error instanceof Error) return error.message;
  return "An unexpected error occurred";
}

export type { ProblemDetails };
