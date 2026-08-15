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
import { AgentsService } from './agents.service';
import { AgentGenerateService } from './agent-generate.service';
import {
  CloneAgentDto,
  CreateAgentDto,
  CreateAgentVersionDto,
  GenerateAgentDto,
  ListAgentsQueryDto,
  UpdateAgentDto,
} from './dto/agent.dto';

@Controller('agents')
export class AgentsController {
  constructor(
    private readonly agentsService: AgentsService,
    private readonly agentGenerateService: AgentGenerateService,
  ) {}

  @Get()
  list(@Query() query: ListAgentsQueryDto) {
    return this.agentsService.list(query);
  }

  @Post('generate')
  generate(@Body() dto: GenerateAgentDto) {
    return this.agentGenerateService.generate(dto);
  }

  @Post()
  create(@Body() dto: CreateAgentDto) {
    return this.agentsService.create(dto);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.agentsService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAgentDto) {
    return this.agentsService.update(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.agentsService.softDelete(id);
    return { deleted: true };
  }

  @Post(':id/clone')
  clone(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CloneAgentDto) {
    return this.agentsService.clone(id, dto);
  }

  @Post(':id/versions')
  createVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateAgentVersionDto,
  ) {
    return this.agentsService.createVersion(id, dto);
  }

  @Get(':id/versions')
  listVersions(@Param('id', ParseUUIDPipe) id: string) {
    return this.agentsService.listVersions(id);
  }

  @Get(':id/versions/:versionNumber')
  getVersion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versionNumber', ParseIntPipe) versionNumber: number,
  ) {
    return this.agentsService.getVersion(id, versionNumber);
  }
}
