import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { EndpointToolsService } from './mcp/endpoint-tools.service.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(helmet());
  app.enableCors({ origin: false, credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // MCP endpoint stays at /mcp (clients expect the well-known path), not under /api/v1.
  app.setGlobalPrefix('api/v1', { exclude: ['mcp'] });

  // Controllers must be registered before the OpenAPI doc (and the MCP tools
  // generated from it) can be built.
  await app.init();

  const swagger = new DocumentBuilder()
    .setTitle('SCTO API')
    .setVersion('0.1.0')
    .setDescription('Solar & CFE Tariff Optimizer API. MCP server is served at /mcp (bearer API key).')
    .build();
  const doc = SwaggerModule.createDocument(app, swagger);
  SwaggerModule.setup('docs', app, doc);

  // One auto-generated MCP tool per controller endpoint, from the same document.
  app.get(EndpointToolsService).setOpenApiDocument(doc, collectControllers(app));

  await app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
}

// Controller prototypes carry the @Public()/Roles metadata the guards read.
function collectControllers(app: INestApplication): Array<{ className: string; prototype: Record<string, any> }> {
  const list: Array<{ className: string; prototype: Record<string, any> }> = [];
  const modules = (app as any).container.getModules() as Map<string, any>;
  for (const module of modules.values()) {
    for (const [type, wrapper] of module.controllers as Map<any, any>) {
      const instance = wrapper?.instance;
      if (!instance || !type?.name) continue;
      list.push({ className: type.name, prototype: Object.getPrototypeOf(instance) });
    }
  }
  return list;
}

bootstrap();
