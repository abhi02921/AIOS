import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ToolsService } from './tools.service';

@Controller('tools')
export class ToolsController {
  constructor(private readonly toolsService: ToolsService) {}

  @Get()
  list() {
    return this.toolsService.list();
  }

  @Get('catalog/snapshot')
  catalogSnapshot() {
    return this.toolsService.getCatalogSnapshot();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.toolsService.findById(id);
  }
}
