import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import {
  PublicTriggerDto,
  StartRunDto,
  ListRunsQueryDto,
} from './dto/start-run.dto.js';
import { RunsService } from './runs.service.js';

@Controller()
export class RunsController {
  constructor(private readonly runsService: RunsService) {}

  @Post('runs')
  @HttpCode(202)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async startRun(
    @Body() dto: StartRunDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const traceId = req.header('traceparent') ?? undefined;
    const result = await this.runsService.start(dto, {
      idempotencyKey,
      traceId,
    });
    if (!result.created) {
      res.status(200);
    }
    return result.run;
  }

  @Get('runs')
  listRuns(@Query() query: ListRunsQueryDto) {
    return this.runsService.listRuns(query);
  }

  @Get('runs/:id')
  getRun(@Param('id', ParseUUIDPipe) id: string) {
    return this.runsService.getRun(id);
  }

  @Get('runs/:id/steps')
  listSteps(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('limit') limit?: number,
    @Query('cursor') cursor?: string,
  ) {
    return this.runsService.listSteps(id, limit, cursor);
  }

  @Post('runs/:id/cancel')
  @HttpCode(202)
  cancelRun(@Param('id', ParseUUIDPipe) id: string) {
    return this.runsService.cancel(id);
  }

  @Post('public/workflows/:id/trigger')
  @HttpCode(202)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async triggerPublic(
    @Param('id', ParseUUIDPipe) workflowId: string,
    @Body() dto: PublicTriggerDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.runsService.triggerPublicRun(
      workflowId,
      dto.inputs,
      idempotencyKey,
    );
    if (!result.created) {
      res.status(200);
    }
    return result.run;
  }
}
