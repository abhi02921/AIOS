import { ProblemDetailsException } from '../../../common/exceptions/problem-details.exception';
import { ProblemType } from '../../../common/constants/app.constants';
import type { ProblemDetails } from '@aios/shared';

export { ProblemDetailsException } from '../../../common/exceptions/problem-details.exception';

export class ProblemException extends ProblemDetailsException {
  constructor(problem: ProblemDetails) {
    super(problem);
  }
}

export function notFoundProblem(
  detail: string,
  instance?: string,
): ProblemDetailsException {
  return new ProblemDetailsException({
    type: ProblemType.NOT_FOUND,
    title: 'Resource not found',
    status: 404,
    detail,
    instance,
  });
}

export function conflictProblem(
  detail: string,
  instance?: string,
): ProblemDetailsException {
  return new ProblemDetailsException({
    type: ProblemType.CONFLICT,
    title: 'Conflict',
    status: 409,
    detail,
    instance,
  });
}

export function validationProblem(
  detail: string,
  instance?: string,
  errors?: ProblemDetails['errors'],
): ProblemDetailsException {
  return new ProblemDetailsException({
    type: ProblemType.VALIDATION,
    title: 'Validation failed',
    status: 422,
    detail,
    instance,
    errors,
  });
}

export function internalProblem(
  detail: string,
  instance?: string,
): ProblemDetailsException {
  return new ProblemDetailsException({
    type: ProblemType.INTERNAL,
    title: 'Internal server error',
    status: 500,
    detail,
    instance,
  });
}
