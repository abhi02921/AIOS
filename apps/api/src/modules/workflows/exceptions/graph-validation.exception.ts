import type { ProblemFieldError } from '@aios/shared';
import { ProblemType } from '../../../common/constants/app.constants';
import {
  ProblemDetailsException,
  ProblemException,
} from '../../workspaces/exceptions/problem.exception';

export function graphValidationProblem(
  detail: string,
  instance?: string,
  errors?: ProblemFieldError[],
): ProblemDetailsException {
  return new ProblemException({
    type: ProblemType.GRAPH_VALIDATION,
    title: 'Graph validation failed',
    status: 422,
    detail,
    instance,
    errors,
  });
}
