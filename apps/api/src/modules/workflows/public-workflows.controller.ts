import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { WorkflowsService } from './workflows.service';

@Controller('public/workflows')
export class PublicWorkflowsController {
  constructor(private readonly workflowsService: WorkflowsService) {}

  @Get(':id/trigger-schema')
  getTriggerSchema(@Param('id', ParseUUIDPipe) id: string) {
    return this.workflowsService.getTriggerSchema(id);
  }
}
