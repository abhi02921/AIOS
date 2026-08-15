export const APP_SCHEMA = 'app';

export const SupervisorStrategy = {
  ROUND_ROBIN: 'round_robin',
  LLM_ROUTING: 'llm_routing',
} as const;

export type SupervisorStrategy =
  (typeof SupervisorStrategy)[keyof typeof SupervisorStrategy];

export const TeamExecutionMode = {
  SEQUENTIAL: 'sequential',
  DYNAMIC: 'dynamic',
} as const;

export type TeamExecutionMode =
  (typeof TeamExecutionMode)[keyof typeof TeamExecutionMode];
