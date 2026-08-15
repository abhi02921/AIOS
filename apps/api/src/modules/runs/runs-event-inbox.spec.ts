import { RunEventType, type RunEventEnvelope } from '@aios/shared';
import { EventInbox } from './entities/event-inbox.entity';
import { ProcessedEvent } from './entities/processed-event.entity';
import { Run } from './entities/run.entity';
import { RunsService, TerminalProjectorError } from './runs.service';

const RUN_ID = '01900000-0000-7000-8000-000000000301';

function event(sequence: number, eventIdSuffix = sequence): RunEventEnvelope {
  return {
    schemaVersion: '1.0',
    eventId: `01900000-0000-7000-8000-${String(eventIdSuffix).padStart(12, '0')}`,
    runId: RUN_ID,
    sequence,
    type: RunEventType.STEP_PROGRESS,
    occurredAt: '2026-07-22T00:00:00.000Z',
    traceId: '01900000000070008000000000000301',
    data: { message: `event-${sequence}` },
  };
}

function harness() {
  const run = { id: RUN_ID, event_sequence: '0' };
  const inboxBySequence = new Map<string, EventInbox>();
  const processedByInboxId = new Map<string, ProcessedEvent>();

  const em = {
    findOne: jest.fn(
      async (
        target: typeof Run | typeof EventInbox | typeof ProcessedEvent,
        options: { where: Record<string, string> },
      ) => {
        if (target === Run) {
          return options.where.id === RUN_ID ? run : null;
        }
        if (target === EventInbox) {
          return inboxBySequence.get(options.where.sequence_no) ?? null;
        }
        return processedByInboxId.get(options.where.event_inbox_id) ?? null;
      },
    ),
    create: jest.fn((_target: unknown, value: object) => value),
    save: jest.fn(async (target: unknown, entity?: object) => {
      const value = (entity ?? target) as EventInbox | ProcessedEvent;
      if (target === EventInbox) {
        inboxBySequence.set(
          (value as EventInbox).sequence_no,
          value as EventInbox,
        );
      }
      if (target === ProcessedEvent) {
        processedByInboxId.set(
          (value as ProcessedEvent).event_inbox_id,
          value as ProcessedEvent,
        );
      }
      return value;
    }),
  };
  const dataSource = {
    transaction: jest.fn(
      async (callback: (manager: typeof em) => Promise<unknown>) =>
        callback(em),
    ),
  };
  const service = Object.assign(Object.create(RunsService.prototype), {
    dataSource,
  }) as RunsService;

  return { service, run, inboxBySequence, processedByInboxId };
}

describe('RunsService durable event inbox ordering', () => {
  it('persists an out-of-order event and drains it when the gap arrives', async () => {
    const { service, run, inboxBySequence, processedByInboxId } = harness();

    await expect(service.projectEvent(event(2))).resolves.toEqual({
      status: 'buffered',
      applied: [],
    });
    expect(run.event_sequence).toBe('0');
    expect(inboxBySequence.has('2')).toBe(true);

    const result = await service.projectEvent(event(1));

    expect(result.status).toBe('applied');
    expect(result.applied.map((item) => item.sequence)).toEqual([1, 2]);
    expect(run.event_sequence).toBe('2');
    expect(processedByInboxId.size).toBe(2);
  });

  it('deduplicates a previously projected event', async () => {
    const { service } = harness();
    await service.projectEvent(event(1));

    await expect(service.projectEvent(event(1))).resolves.toEqual({
      status: 'duplicate',
      applied: [],
    });
  });

  it('rejects conflicting event IDs for the same run sequence', async () => {
    const { service } = harness();
    await service.projectEvent(event(2));

    await expect(service.projectEvent(event(2, 99))).rejects.toThrow(
      TerminalProjectorError,
    );
  });
});
