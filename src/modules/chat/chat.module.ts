import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';
import { EndpointToolsService } from '../../mcp/endpoint-tools.service.js';
import { McpServerModule } from '../../mcp/mcp.module.js';

@Module({
  imports: [McpServerModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}
