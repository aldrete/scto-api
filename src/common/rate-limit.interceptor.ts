import { CallHandler, ExecutionContext, Injectable, HttpException, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from './public.decorator.js';

// In-memory fixed window. Single API instance behind Caddy; swap for Redis when scaled horizontally.
@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  constructor(private readonly reflector: Reflector) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<any> {
    const req = ctx.switchToHttp().getRequest();
    // Skip self-calls from the MCP/chat executor (shared loopback IP would exhaust the bucket).
    const internalSecret = process.env.INTERNAL_API_SECRET || 'scto-internal-dev';
    if (req.headers?.['x-scto-internal'] === internalSecret) return next.handle();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    const limit = isPublic ? 120 : 60;
    const windowMs = 60_000;
    const key = `${isPublic ? 'pub' : 'adm'}:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
    const now = Date.now();
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + windowMs });
    } else if (entry.count >= limit) {
      throw new HttpException('Rate limit exceeded', 429);
    } else {
      entry.count++;
    }
    return next.handle();
  }
}
