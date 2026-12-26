import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    // MCP tool/resource invocations use args [input, ctx], not [req, res]:
    // log and let @nestjs/mcp map the error to a protocol result.
    if (!res || typeof res.status !== 'function') {
      if (!(exception instanceof HttpException)) {
        this.logger.error('Unhandled exception', exception instanceof Error ? exception.stack : String(exception));
      }
      return;
    }
    const req = ctx.getRequest<Request>();
    if (!(exception instanceof HttpException)) {
      this.logger.error('Unhandled exception', exception instanceof Error ? exception.stack : String(exception));
    }
    const status = exception instanceof HttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;
    const payload = exception instanceof HttpException ? exception.getResponse() : null;
    const body = typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : {};
    res.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: req.url,
      message: body.message ?? (status === 500 ? 'Internal server error' : String(exception)),
      error: body.error ?? (status === 500 ? 'Internal Server Error' : 'Error'),
      ...(Array.isArray(body.errors) ? { errors: body.errors } : {}),
    });
  }
}
