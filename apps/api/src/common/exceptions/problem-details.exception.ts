import { HttpException } from '@nestjs/common';
import type { ProblemDetails } from '@aios/shared';

export class ProblemDetailsException extends HttpException {
  constructor(private readonly problemDetails: ProblemDetails) {
    super(problemDetails, problemDetails.status);
  }

  getProblemDetails(): ProblemDetails {
    return this.problemDetails;
  }
}

export function isProblemDetailsException(
  error: unknown,
): error is ProblemDetailsException {
  return error instanceof ProblemDetailsException;
}
