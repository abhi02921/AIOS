import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ConnectorsService } from './connectors.service';
import {
  ConnectConnectorDto,
  CreateConnectorDto,
  UpdateConnectorDto,
} from './dto/connector.dto';

@Controller('connectors')
export class ConnectorsController {
  constructor(private readonly connectorsService: ConnectorsService) {}

  @Get()
  list() {
    return this.connectorsService.listCatalog();
  }

  @Get('connections')
  listConnections() {
    return this.connectorsService.listConnections();
  }

  @Get('oauth/callback')
  async oauthCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Res() response: Response,
  ) {
    await this.connectorsService.completeOAuth(code, state, error);
    const webOrigin =
      process.env.CORS_ORIGIN?.split(',')[0]?.trim() ?? 'http://localhost:3000';
    response.redirect(`${webOrigin}/tools?connected=1`);
  }

  @Post()
  create(@Body() dto: CreateConnectorDto) {
    return this.connectorsService.createCustom(dto);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateConnectorDto,
  ) {
    return this.connectorsService.update(id, dto);
  }

  @Post(':id/connect')
  connect(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConnectConnectorDto,
  ) {
    return this.connectorsService.connect(id, dto);
  }

  @Delete('connections/:id')
  disconnect(@Param('id', ParseUUIDPipe) id: string) {
    return this.connectorsService.disconnect(id);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.connectorsService.remove(id);
  }
}
