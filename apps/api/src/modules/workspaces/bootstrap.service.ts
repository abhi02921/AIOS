import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { WorkspacesService } from './workspaces.service';

@Injectable()
export class BootstrapService implements OnModuleInit {
  private readonly logger = new Logger(BootstrapService.name);

  constructor(private readonly workspacesService: WorkspacesService) {}

  async onModuleInit(): Promise<void> {
    const workspace = await this.workspacesService.ensureDefaultWorkspace();
    this.logger.log(
      `Default workspace ready: ${workspace.id} (${workspace.name})`,
    );
  }
}
