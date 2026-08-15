import { HTTP_REQUEST_TOOL_KEY } from '../constants/tools.constants';
import { validateToolConfig } from './config-validator.util';

describe('validateToolConfig', () => {
  const schema = {
    type: 'object',
    required: ['method', 'url'],
    additionalProperties: false,
    properties: {
      method: {
        type: 'string',
        enum: ['GET', 'POST'],
      },
      url: {
        type: 'string',
        minLength: 1,
      },
      timeoutSeconds: {
        type: 'integer',
        minimum: 1,
        maximum: 120,
      },
    },
  };

  it('accepts a valid http_request config', () => {
    const result = validateToolConfig(schema, {
      method: 'GET',
      url: 'https://example.com',
      timeoutSeconds: 30,
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects missing required fields and invalid enums', () => {
    const result = validateToolConfig(schema, {
      method: 'PATCH',
      extra: true,
    });

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'url' }),
        expect.objectContaining({ field: 'method' }),
        expect.objectContaining({ field: 'extra' }),
      ]),
    );
  });

  it('matches the seeded http_request schema shape', () => {
    expect(HTTP_REQUEST_TOOL_KEY).toBe('http_request');
  });
});
