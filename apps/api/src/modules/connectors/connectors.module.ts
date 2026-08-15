import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Tool } from '../tools/entities/tool.entity';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { ConnectorsController } from './connectors.controller';
import { ConnectorsService } from './connectors.service';
import { ConnectorConnection } from './entities/connector-connection.entity';
import { Connector } from './entities/connector.entity';
import { McpHttpClient } from './mcp-http.client';

@Module({
  imports: [
    TypeOrmModule.forFeature([Connector, ConnectorConnection, Tool]),
    WorkspacesModule,
  ],
  controllers: [ConnectorsController],
  providers: [ConnectorsService, McpHttpClient],
  exports: [ConnectorsService],
})
export class ConnectorsModule {}
