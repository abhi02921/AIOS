import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { ProblemType } from '../constants/app.constants';
import { ProblemDetailsException } from '../exceptions/problem-details.exception';
import { ProblemDetailsFilter } from './problem-details.filter';

describe('ProblemDetailsFilter', () => {
  const filter = new ProblemDetailsFilter();

  function createHost(requestUrl = '/api/v1/runs') {
    const response = {
      status: jest.fn().mockReturnThis(),
      setHeader: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    const request = {
      method: 'GET',
      url: requestUrl,
    };

    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;

    return { host, response };
  }

  it('formats ProblemDetailsException responses', () => {
    const { host, response } = createHost('/api/v1/workflows/missing');

    filter.catch(
      new ProblemDetailsException({
        type: ProblemType.NOT_FOUND,
        title: 'Not Found',
        status: 404,
        detail: 'Workflow not found.',
      }),
      host,
    );

    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'application/problem+json',
    );
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ProblemType.NOT_FOUND,
        instance: '/api/v1/workflows/missing',
      }),
    );
  });

  it('maps HttpException responses to problem details', () => {
    const { host, response } = createHost();

    filter.catch(new HttpException('Bad input', HttpStatus.BAD_REQUEST), host);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 400,
        detail: 'Bad input',
      }),
    );
  });

  it('never swallows unknown errors as success responses', () => {
    const { host, response } = createHost();

    filter.catch(new Error('boom'), host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ProblemType.INTERNAL,
        status: 500,
      }),
    );
  });
});
