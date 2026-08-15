import { DataSource, InsertEvent } from 'typeorm';
import { AgentVersionSubscriber } from './agent-version.subscriber';
import { AgentVersion } from './entities/agent-version.entity';

describe('AgentVersionSubscriber', () => {
  it('recomputes version_count and current_version_id after insert', async () => {
    const subscriber = new AgentVersionSubscriber({
      subscribers: [],
    } as unknown as DataSource);
    const update = jest.fn().mockResolvedValue(undefined);
    const manager = {
      query: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ count: '2' }),
      })),
      update,
    };

    const version = {
      id: 'v2',
      agentId: 'a1',
    } as AgentVersion;

    await subscriber.afterInsert({
      entity: version,
      manager,
    } as unknown as InsertEvent<AgentVersion>);

    expect(manager.query).toHaveBeenCalledWith(
      `SELECT pg_advisory_xact_lock(hashtext($1))`,
      ['agents:a1'],
    );
    expect(update).toHaveBeenCalledWith(
      expect.anything(),
      { id: 'a1' },
      { currentVersionId: 'v2', versionCount: 2 },
    );
  });
});
