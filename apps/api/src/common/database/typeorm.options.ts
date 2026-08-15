import { join } from 'node:path';
import type { PostgresDataSourceOptions } from 'typeorm/driver/postgres/PostgresDataSourceOptions';
import type { AppConfiguration } from '../../config/configuration.factory';
import { NodeEnvironment } from '../../config/node-environment.enum';
import { SnakeNamingStrategy } from './snake-naming.strategy';

export function createTypeOrmDataSourceOptions(
  config: AppConfiguration,
): PostgresDataSourceOptions {
  const isDevelopment = config.nodeEnv === NodeEnvironment.Development;

  return {
    type: 'postgres',
    url: config.database.url,
    namingStrategy: new SnakeNamingStrategy(),
    synchronize: false,
    migrationsRun: config.nodeEnv !== NodeEnvironment.Test,
    migrationsTableName: 'aios_migrations',
    migrations: [join(__dirname, '../../database/migrations/*.{ts,js}')],
    logging: isDevelopment ? ['error', 'warn', 'schema'] : ['error'],
    entities: [join(__dirname, '../../**/*.entity.{ts,js}')],
    extra: {
      max: 20,
    },
  };
}

export function createNestTypeOrmModuleOptions(
  config: AppConfiguration,
): PostgresDataSourceOptions & { autoLoadEntities: true } {
  return {
    ...createTypeOrmDataSourceOptions(config),
    autoLoadEntities: true,
  };
}
