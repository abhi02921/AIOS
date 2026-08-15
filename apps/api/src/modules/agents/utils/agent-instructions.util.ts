import { validationProblem } from '../../workspaces/exceptions/problem.exception';

export interface AgentInstructionInput {
  instructions?: string | null;
  systemPrompt?: string | null;
  role?: string | null;
  goal?: string | null;
}

export function resolveAgentInstructions(input: AgentInstructionInput): string {
  const instructions = input.instructions?.trim();
  if (instructions) {
    return instructions;
  }

  const prompt = input.systemPrompt?.trim() ?? '';
  const role = input.role?.trim();
  const goal = input.goal?.trim();
  if (role || goal) {
    const header = [
      role ? `You are ${role}.` : null,
      goal ? `Goal: ${goal}.` : null,
    ]
      .filter((part): part is string => Boolean(part))
      .join(' ');
    return prompt ? `${header}\n\n${prompt}` : header;
  }

  if (prompt) {
    return prompt;
  }

  throw validationProblem(
    'Agent instructions are required (send instructions, or a systemPrompt / role / goal)',
  );
}

export function parseStoredTemperature(
  value: string | null | undefined,
): number | null {
  if (value == null || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
