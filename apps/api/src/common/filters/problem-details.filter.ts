import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ProblemDetails } from '@aios/shared';
import type { Request, Response } from 'express';
import { PROBLEM_CONTENT_TYPE, ProblemType } from '../constants/app.constants';
import { isProblemDetailsException } from '../exceptions/problem-details.exception';
import { redactSensitiveValue } from '../redaction/redaction.util';

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const problem = this.toProblemDetails(exception, request.url);
    this.logException(exception, problem, request.method, request.url);

    response
      .status(problem.status)
      .setHeader('Content-Type', PROBLEM_CONTENT_TYPE)
      .json(problem);
  }

  private toProblemDetails(
    exception: unknown,
    instance: string,
  ): ProblemDetails {
    if (isProblemDetailsException(exception)) {
      const problem = exception.getProblemDetails();
      return {
        ...problem,
        instance: problem.instance ?? instance,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const detail =
        typeof response === 'string'
          ? response
          : typeof response === 'object' &&
              response !== null &&
              'message' in response
            ? this.formatHttpExceptionMessage(response.message)
            : exception.message;

      return {
        type: this.mapStatusToProblemType(status),
        title: HttpStatus[status] ?? 'Error',
        status,
        detail,
        instance,
      };
    }

    return {
      type: ProblemType.INTERNAL,
      title: 'Internal Server Error',
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      detail: 'An unexpected error occurred.',
      instance,
    };
  }

  private mapStatusToProblemType(status: number): string {
    switch (status) {
      case 404:
        return ProblemType.NOT_FOUND;
      case 409:
        return ProblemType.CONFLICT;
      case 400:
      case 422:
        return ProblemType.VALIDATION;
      case 429:
        return ProblemType.RATE_LIMIT;
      default:
        return ProblemType.INTERNAL;
    }
  }

  private formatHttpExceptionMessage(message: unknown): string {
    if (typeof message === 'string') {
      return message;
    }
    if (Array.isArray(message)) {
      return message.map(String).join('; ');
    }
    return 'Request failed.';
  }

  private logException(
    exception: unknown,
    problem: ProblemDetails,
    method: string,
    url: string,
  ): void {
    const payload = redactSensitiveValue({
      method,
      url,
      status: problem.status,
      type: problem.type,
      detail: problem.detail,
    });

    if (problem.status >= 500) {
      this.logger.error(
        payload,
        exception instanceof Error ? exception.stack : undefined,
      );
      return;
    }

    this.logger.warn(JSON.stringify(payload));
  }
}
