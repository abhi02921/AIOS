export interface WsRunEventEnvelope {
  schemaVersion: "1.0";
  eventId: string;
  runId: string;
  sequence: number;
  type: string;
  occurredAt: string;
  traceId: string;
  data: Record<string, unknown>;
}

export type IngestResult = "accepted" | "duplicate" | "gap";

export class RunEventStore {
  private events = new Map<string, WsRunEventEnvelope>();
  private lastSequence = 0;
  readonly runId: string;

  constructor(runId: string) {
    this.runId = runId;
  }

  ingest(event: WsRunEventEnvelope): IngestResult {
    if (this.events.has(event.eventId)) return "duplicate";
    if (this.lastSequence > 0 && event.sequence > this.lastSequence + 1) {
      return "gap";
    }
    this.events.set(event.eventId, event);
    this.lastSequence = Math.max(this.lastSequence, event.sequence);
    return "accepted";
  }

  getEvents(): WsRunEventEnvelope[] {
    return [...this.events.values()].sort((a, b) => a.sequence - b.sequence);
  }

  getLastSequence(): number {
    return this.lastSequence;
  }

  hasGap(nextSequence: number): boolean {
    return this.lastSequence > 0 && nextSequence > this.lastSequence + 1;
  }

  reset() {
    this.events.clear();
    this.lastSequence = 0;
  }

  merge(events: WsRunEventEnvelope[]) {
    for (const event of events) {
      this.ingest(event);
    }
  }
}
