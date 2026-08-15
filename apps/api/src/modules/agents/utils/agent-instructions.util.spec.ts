import { ProblemDetailsException } from '../../workspaces/exceptions/problem.exception';
import {
  parseStoredTemperature,
  resolveAgentInstructions,
} from './agent-instructions.util';

describe('resolveAgentInstructions', () => {
  it('prefers instructions over legacy fields', () => {
    expect(
      resolveAgentInstructions({
        instructions: 'Follow the brief.',
        systemPrompt: 'ignored',
        role: 'pm',
        goal: 'scope',
      }),
    ).toBe('Follow the brief.');
  });

  it('composes role and goal with systemPrompt once', () => {
    expect(
      resolveAgentInstructions({
        role: 'QA reviewer',
        goal: 'Find regressions',
        systemPrompt: 'Return findings.',
      }),
    ).toBe('You are QA reviewer. Goal: Find regressions.\n\nReturn findings.');
  });

  it('rejects an empty payload', () => {
    expect(() => resolveAgentInstructions({})).toThrow(ProblemDetailsException);
  });
});

describe('parseStoredTemperature', () => {
  it('returns null for blank or non-numeric values', () => {
    expect(parseStoredTemperature(null)).toBeNull();
    expect(parseStoredTemperature('')).toBeNull();
    expect(parseStoredTemperature('nope')).toBeNull();
    expect(parseStoredTemperature('0.70')).toBe(0.7);
  });
});
