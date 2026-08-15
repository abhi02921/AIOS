export const APP_DB_SCHEMA = 'app' as const;

export const PROBLEM_BASE_URI = 'https://aios.dev/problems' as const;

export const ProblemType = {
  VALIDATION: `${PROBLEM_BASE_URI}/validation`,
  GRAPH_VALIDATION: `${PROBLEM_BASE_URI}/graph-validation`,
  NOT_FOUND: `${PROBLEM_BASE_URI}/not-found`,
  CONFLICT: `${PROBLEM_BASE_URI}/conflict`,
  RATE_LIMIT: `${PROBLEM_BASE_URI}/rate-limit`,
  INTERNAL: `${PROBLEM_BASE_URI}/internal`,
} as const;

export type ProblemType = (typeof ProblemType)[keyof typeof ProblemType];

export const PAGINATION_DEFAULT_LIMIT = 20;
export const PAGINATION_MAX_LIMIT = 100;

export const RATE_LIMITS = {
  RUNS_PER_MINUTE: 60,
  PUBLIC_TRIGGER_PER_MINUTE: 30,
  TRIGGER_SCHEMA_PER_MINUTE: 120,
} as const;

export const PROBLEM_CONTENT_TYPE = 'application/problem+json' as const;

export const DEFAULT_WORKSPACE_ID = '01900000-0000-7000-8000-000000000001';
