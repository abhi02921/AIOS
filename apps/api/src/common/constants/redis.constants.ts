export const REDIS_STREAMS = {
  RUN_JOBS: 'aios:run:jobs',
  RUN_EVENTS: 'aios:run:events',
  RUN_EVENTS_DLQ: 'aios:run:events:dlq',
} as const;

export type RedisStreamName =
  (typeof REDIS_STREAMS)[keyof typeof REDIS_STREAMS];

export const REDIS_CHANNELS = {
  RUN_CONTROL: 'aios:run:control',
} as const;

export type RedisChannelName =
  (typeof REDIS_CHANNELS)[keyof typeof REDIS_CHANNELS];

export const REDIS_CONSUMER_GROUPS = {
  RUNTIME_WORKERS: 'runtime-workers',
  API_CONSUMERS: 'api-consumers',
} as const;

export type RedisConsumerGroup =
  (typeof REDIS_CONSUMER_GROUPS)[keyof typeof REDIS_CONSUMER_GROUPS];

export const REDIS_KEY_PREFIX = {
  RUN_SEQ: 'aios:run:seq',
  RUN_LEASE: 'aios:run:lease',
} as const;

export function runSequenceKey(runId: string): string {
  return `${REDIS_KEY_PREFIX.RUN_SEQ}:${runId}`;
}

export function runLeaseKey(runId: string): string {
  return `${REDIS_KEY_PREFIX.RUN_LEASE}:${runId}`;
}

export const REDIS_STREAM_FIELD = {
  PAYLOAD: 'payload',
} as const;

export const REDIS_DLQ_FIELDS = {
  ORIGINAL_ID: 'originalId',
  EVENT: 'event',
  ERROR: 'error',
  FAILED_AT: 'failedAt',
} as const;

export const RUN_CONTROL_SIGNAL = {
  CANCEL: 'cancel',
} as const;

export type RunControlSignal =
  (typeof RUN_CONTROL_SIGNAL)[keyof typeof RUN_CONTROL_SIGNAL];

export interface RunControlMessage {
  runId: string;
  signal: RunControlSignal;
}
