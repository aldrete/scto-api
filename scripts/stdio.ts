// Stdio transport for local MCP clients (Claude Desktop, Claude Code, IDEs).
// Same tools/resources as the HTTP endpoint; launched as a local process.
// Configure with: { "command": "node", "args": ["dist/scripts/stdio.js"], "env": { "MCP_API_KEY": "..." } }
import { NestFactory } from '@nestjs/core';
import { McpStdioLogger, McpStdioServer } from '@nestjs/mcp';
import { AppModule } from '../src/app.module.js';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: new McpStdioLogger(),
  });
  await app.get(McpStdioServer).listen();
  await app.close();
}
bootstrap();
