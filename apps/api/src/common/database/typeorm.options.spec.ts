import { createTypeOrmDataSourceOptions } from './typeorm.options';
import { SnakeNamingStrategy } from './snake-naming.strategy';
import type { AppConfiguration } from '../../config/configuration.factory';

describe('createTypeOrmDataSourceOptions', () => {
  const config = {
    nodeEnv: 'development',
    database: {
      url: 'postgresql://aios:aios@localhost:5432/aios',
    },
  } as AppConfiguration;

  it('lets migrations create the app schema and uses snake naming', () => {
    const options = createTypeOrmDataSourceOptions(config);

    expect(options.schema).toBeUndefined();
    expect(options.migrationsTableName).toBe('aios_migrations');
    expect(options.namingStrategy).toBeInstanceOf(SnakeNamingStrategy);
    expect(options.synchronize).toBe(false);
    expect(options.migrations).toEqual([
      expect.stringContaining('database/migrations'),
    ]);
  });
});
