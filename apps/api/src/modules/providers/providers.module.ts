import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ModelChatClient } from './model-chat.client';
import { ProvidersController } from './providers.controller';
import { ProvidersService } from './providers.service';

@Module({
  imports: [ConfigModule],
  controllers: [ProvidersController],
  providers: [ProvidersService, ModelChatClient],
  exports: [ProvidersService, ModelChatClient],
})
export class ProvidersModule {}
