import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  InstantiateTemplateDto,
  ListTemplatesQueryDto,
} from './dto/template.dto';
import { TemplatesService } from './templates.service';

@Controller('templates')
export class TemplatesController {
  constructor(private readonly templatesService: TemplatesService) {}

  @Get()
  list(@Query() query: ListTemplatesQueryDto) {
    return this.templatesService.list(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.templatesService.findOne(id);
  }

  @Post(':id/instantiate')
  instantiate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InstantiateTemplateDto,
  ) {
    return this.templatesService.instantiate(id, dto);
  }
}
