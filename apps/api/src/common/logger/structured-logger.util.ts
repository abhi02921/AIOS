import { Logger } from '@nestjs/common';
import { redactSensitiveValue } from '../redaction/redaction.util';

export type LogLevel = 'debug' | 'error' | 'log' | 'verbose' | 'warn';

export interface StructuredLogFields {
  traceId?: string;
  runId?: string;
  jobId?: string;
  workerId?: string;
  context?: string;
  [key: string]: unknown;
}

export interface StructuredLogEntry extends StructuredLogFields {
  level: LogLevel;
  message: string;
  timestamp: string;
}

export function buildStructuredLogEntry(
  level: LogLevel,
  message: string,
  fields: StructuredLogFields = {},
): StructuredLogEntry {
  return redactSensitiveValue({
    level,
    message,
    timestamp: new Date().toISOString(),
    ...fields,
  });
}

export function serializeStructuredLog(entry: StructuredLogEntry): string {
  return JSON.stringify(entry);
}

export class StructuredLogger {
  constructor(private readonly logger: Logger) {}

  log(message: string, fields?: StructuredLogFields): void {
    this.write('log', message, fields);
  }

  warn(message: string, fields?: StructuredLogFields): void {
    this.write('warn', message, fields);
  }

  error(message: string, error?: unknown, fields?: StructuredLogFields): void {
    const entry = buildStructuredLogEntry('error', message, {
      ...fields,
      error:
        error instanceof Error
          ? { name: error.name, message: error.message, stack: error.stack }
          : error,
    });
    this.logger.error(serializeStructuredLog(entry));
  }

  debug(message: string, fields?: StructuredLogFields): void {
    this.write('debug', message, fields);
  }

  verbose(message: string, fields?: StructuredLogFields): void {
    this.write('verbose', message, fields);
  }

  private write(
    level: LogLevel,
    message: string,
    fields: StructuredLogFields = {},
  ): void {
    const entry = buildStructuredLogEntry(level, message, fields);
    const serialized = serializeStructuredLog(entry);

    switch (level) {
      case 'warn':
        this.logger.warn(serialized);
        break;
      case 'debug':
        this.logger.debug(serialized);
        break;
      case 'verbose':
        this.logger.verbose(serialized);
        break;
      default:
        this.logger.log(serialized);
    }
  }
}

export function createStructuredLogger(context: string): StructuredLogger {
  return new StructuredLogger(new Logger(context));
}
