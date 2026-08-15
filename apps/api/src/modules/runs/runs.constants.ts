export const APP_SCHEMA = 'app';

export const DEFAULT_WORKSPACE_ID = '01900000-0000-7000-8000-000000000001';

export const REDIS_STREAM_RUN_JOBS = 'aios:run:jobs';
export const REDIS_STREAM_RUN_EVENTS = 'aios:run:events';
export const REDIS_STREAM_RUN_EVENTS_DLQ = 'aios:run:events:dlq';
export const REDIS_CHANNEL_RUN_CONTROL = 'aios:run:control';
export const REDIS_CONSUMER_GROUP_API = 'api-consumers';
export const REDIS_LEASE_KEY_PREFIX = 'aios:run:lease:';

export const DISPATCH_INTERVAL_MS = 1_000;
export const DISPATCH_BATCH_SIZE = 50;
export const RECONCILE_INTERVAL_MS = 60_000;
export const QUEUED_STALE_MS = 300_000;
export const RUNNING_STALE_MS = 120_000;
export const REORDER_WINDOW_MS = 5_000;
export const EVENT_RECLAIM_INTERVAL_MS = 5_000;
export const EVENT_RECLAIM_MIN_IDLE_MS = 15_000;
export const OUTBOX_MAX_ATTEMPTS = 10;
export const OUTBOX_BASE_BACKOFF_MS = 1_000;

export const RUN_TERMINAL_STATUSES = new Set([
  'completed',
  'failed',
  'canceled',
  'halted_budget',
]);

export const STEP_TERMINAL_STATUSES = new Set([
  'succeeded',
  'failed',
  'skipped',
  'canceled',
]);
