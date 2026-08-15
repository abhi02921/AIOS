import { ProblemDetailsException } from './problem-details.exception';

describe('ProblemDetailsException', () => {
  it('wraps RFC7807 payloads', () => {
    const problem = {
      type: 'https://aios.dev/problems/not-found',
      title: 'Not Found',
      status: 404,
      detail: 'Resource missing.',
    };

    const exception = new ProblemDetailsException(problem);

    expect(exception.getStatus()).toBe(404);
    expect(exception.getProblemDetails()).toEqual(problem);
  });
});
