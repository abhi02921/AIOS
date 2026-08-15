import { RunEventType, type RunEventEnvelope } from '@aios/shared';
import { RunEventsInboxConsumer } from './run-events-inbox.consumer';

const RUN_ID = '01900000-0000-7000-8000-000000000201';

function event(sequence: number): RunEventEnvelope {
  return {
    schemaVersion: '1.0',
    eventId: `01900000-0000-7000-8000-${String(sequence).padStart(12, '0')}`,
    runId: RUN_ID,
    sequence,
    type: RunEventType.STEP_PROGRESS,
    occurredAt: '2026-07-22T00:00:00.000Z',
    traceId: '01900000000070008000000000000201',
    data: { message: `event-${sequence}` },
  };
}

function fields(envelope: RunEventEnvelope): string[] {
  return ['payload', JSON.stringify(envelope)];
}

describe('RunEventsInboxConsumer recovery', () => {
  it('claims and processes stale pending events', async () => {
    const client = {
      xautoclaim: jest
        .fn()
        .mockResolvedValue(['0-0', [['1-0', fields(event(1))]], []]),
      xack: jest.fn().mockResolvedValue(1),
    };
    const projector = {
      project: jest.fn().mockResolvedValue({
        status: 'applied',
        applied: [event(1)],
      }),
    };
    const gateway = { emitFromRuntime: jest.fn() };
    const consumer = new RunEventsInboxConsumer(
      { client } as never,
      projector as never,
      { sendToDlq: jest.fn() } as never,
      gateway as never,
    );

    await (
      consumer as unknown as {
        reclaimStaleMessagesIfDue(): Promise<void>;
      }
    ).reclaimStaleMessagesIfDue();

    expect(projector.project).toHaveBeenCalledWith(event(1));
    expect(gateway.emitFromRuntime).toHaveBeenCalledWith(event(1));
    expect(client.xack).toHaveBeenCalledWith(
      'aios:run:events',
      'api-consumers',
      '1-0',
    );
  });

  it('acknowledges durably buffered events and emits them after the gap fills', async () => {
    const client = {
      xack: jest.fn().mockResolvedValue(1),
    };
    const projector = {
      project: jest
        .fn()
        .mockResolvedValueOnce({
          status: 'buffered',
          applied: [],
        })
        .mockResolvedValueOnce({
          status: 'applied',
          applied: [event(1), event(2)],
        }),
    };
    const gateway = { emitFromRuntime: jest.fn() };
    const consumer = new RunEventsInboxConsumer(
      { client } as never,
      projector as never,
      { sendToDlq: jest.fn() } as never,
      gateway as never,
    );
    const handleMessage = (
      consumer as unknown as {
        handleMessage(streamId: string, value: string[]): Promise<void>;
      }
    ).handleMessage.bind(consumer);

    await handleMessage('2-0', fields(event(2)));
    expect(client.xack).toHaveBeenCalledWith(
      'aios:run:events',
      'api-consumers',
      '2-0',
    );
    expect(gateway.emitFromRuntime).not.toHaveBeenCalled();

    await handleMessage('1-0', fields(event(1)));

    expect(projector.project).toHaveBeenNthCalledWith(1, event(2));
    expect(projector.project).toHaveBeenNthCalledWith(2, event(1));
    expect(gateway.emitFromRuntime).toHaveBeenNthCalledWith(1, event(1));
    expect(gateway.emitFromRuntime).toHaveBeenNthCalledWith(2, event(2));
    expect(client.xack).toHaveBeenCalledWith(
      'aios:run:events',
      'api-consumers',
      '1-0',
    );
  });
});
