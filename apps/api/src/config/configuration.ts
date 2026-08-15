import { buildAppConfiguration } from './configuration.factory';
import { validateEnv } from './env.validation';

export type { AppConfiguration } from './configuration.factory';
export { buildAppConfiguration } from './configuration.factory';

export default (): ReturnType<typeof buildAppConfiguration> =>
  buildAppConfiguration(validateEnv(process.env));
