import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { WorkflowsService } from './workflows.service';
import { WorkflowGenerateService } from './workflow-generate.service';
import {
  CreateWorkflowDto,
  CreateWorkflowVersionDto,
  GenerateWorkflowDto,
  ImportWorkflowDto,
  ListWorkflowsQueryDto,
  UpdateWorkflowDto,
  ValidateGraphSpecDto,
} from './dto/workflow.dto';

@Controller('workflows')
export class WorkflowsController {
  constructor(
    private readonly workflowsService: WorkflowsService,
    private readonly workflowGenerateService: WorkflowGenerateService,
  ) {}

  @Get()
  list(@Query() query: ListWorkflowsQueryDto) {
    return this.workflowsService.list(query);
  }

  @Post()
  create(@Body() dto: CreateWorkflowDto) {
    return this.workflowsService.create(dto);
  }

  @Post('generate')
  generate(@Body() dto: GenerateWorkflowDto) {
    return this.workflowGenerateService.generate(dto);
  }

  @Post('import')
  import(@Body() dto: ImportWorkflowDto) {
    return this.workflowsService.importWorkflow(dto);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.workflowsService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWorkflowDto,
  ) {
    return this.workflowsService.update(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.workflowsService.softDelete(id);
    return { deleted: true };
  }

  @Post(':id/versions')
  createVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateWorkflowVersionDto,
  ) {
    return this.workflowsService.createVersion(id, dto);
  }

  @Get(':id/versions')
  listVersions(@Param('id', ParseUUIDPipe) id: string) {
    return this.workflowsService.listVersions(id);
  }

  @Get(':id/versions/:versionNumber')
  getVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionNumber', ParseIntPipe) versionNumber: number,
  ) {
    return this.workflowsService.getVersion(id, versionNumber);
  }

  @Post(':id/validate')
  validate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ValidateGraphSpecDto,
  ) {
    return this.workflowsService.validate(id, dto.graphSpec);
  }

  @Get(':id/export')
  export(@Param('id', ParseUUIDPipe) id: string) {
    return this.workflowsService.exportWorkflow(id);
  }
}
