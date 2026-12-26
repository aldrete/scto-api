import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(helmet());
  app.enableCors({ origin: false, credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // MCP endpoint stays at /mcp (clients expect the well-known path), not under /api/v1.
  app.setGlobalPrefix('api/v1', { exclude: ['mcp'] });

  const swagger = new DocumentBuilder()
    .setTitle('SCTO API')
    .setVersion('0.1.0')
    .setDescription('Solar & CFE Tariff Optimizer API. MCP server is served at /mcp (bearer API key).')
    .build();
  const doc = SwaggerModule.createDocument(app, swagger);
  SwaggerModule.setup('docs', app, doc);

  await app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
}
bootstrap();
