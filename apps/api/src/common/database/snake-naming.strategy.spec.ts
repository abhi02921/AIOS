import { SnakeNamingStrategy } from './snake-naming.strategy';

describe('SnakeNamingStrategy', () => {
  const strategy = new SnakeNamingStrategy();

  it('pluralizes and snake_cases table names', () => {
    expect(strategy.tableName('AgentVersion', undefined)).toBe(
      'agent_versions',
    );
    expect(strategy.tableName('Run', undefined)).toBe('runs');
  });

  it('snake_cases column names', () => {
    expect(strategy.columnName('workflowVersionId', undefined, [])).toBe(
      'workflow_version_id',
    );
    expect(strategy.columnName('createdAt', undefined, [])).toBe('created_at');
  });

  it('snake_cases join column names', () => {
    expect(strategy.joinColumnName('workflow', 'id')).toBe('workflow_id');
  });

  it('respects custom table names', () => {
    expect(strategy.tableName('Run', 'custom_runs')).toBe('custom_runs');
  });
});
