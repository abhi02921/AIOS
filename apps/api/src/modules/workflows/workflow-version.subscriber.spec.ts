import { DataSource } from 'typeorm';
import { WorkflowVersionSubscriber } from './workflow-version.subscriber';
import { Workflow } from './entities/workflow.entity';
import { WorkflowVersion } from './entities/workflow-version.entity';

describe('WorkflowVersionSubscriber', () => {
  it('updates workflow version_count and current_version_id after insert', async () => {
    const subscriber = new WorkflowVersionSubscriber({
      subscribers: [],
    } as unknown as DataSource);
    const version = {
      id: 'wv_1',
      workflowId: 'wf_1',
      versionNumber: 1,
    } as WorkflowVersion;

    const manager = {
      query: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ count: '1' }),
      }),
      update: jest.fn().mockResolvedValue(undefined),
    };

    await subscriber.afterInsert({
      entity: version,
      manager,
    } as never);

    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('pg_advisory_xact_lock'),
      ['workflows:wf_1'],
    );
    expect(manager.update).toHaveBeenCalledWith(
      Workflow,
      { id: 'wf_1' },
      {
        currentVersionId: 'wv_1',
        versionCount: 1,
      },
    );
  });
});
