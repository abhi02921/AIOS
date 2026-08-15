import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { EnvironmentVariables } from './env.variables';

function formatValidationErrors(
  errors: ReturnType<typeof validateSync>,
): string {
  return errors
    .flatMap((error) => {
      if (error.constraints) {
        return Object.values(error.constraints);
      }
      return [`${error.property}: invalid value`];
    })
    .join('; ');
}

export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validated, {
    skipMissingProperties: false,
    whitelist: true,
  });

  if (errors.length > 0) {
    throw new Error(
      `Environment validation failed: ${formatValidationErrors(errors)}`,
    );
  }

  return validated;
}
