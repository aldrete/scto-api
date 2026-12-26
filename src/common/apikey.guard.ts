import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { McpExecutionContext } from '@nestjs/mcp';
import { timingSafeEqual } from 'node:crypto';

// Bearer API-key guard for MCP clients (external assistants, not browser sessions).
// MCP controllers/tools opt out of the session AuthGuard via @Public() and use this instead.
// Works in both contexts: the HTTP /mcp request and the per-tool-call MCP context
// (whose switchToHttp args are [input, ctx], so the request comes from McpExecutionContext).
@Injectable()
export class ApiKeyGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = this.resolveRequest(ctx);
    const expected = process.env.MCP_API_KEY;
    if (!expected) throw new UnauthorizedException('MCP_API_KEY not configured');
    const auth = String(req?.headers?.authorization || '');
    if (!auth.startsWith('Bearer ')) throw new UnauthorizedException('Bearer API key required');
    const provided = auth.slice(7).trim();
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid API key');
    }
    return true;
  }

  private resolveRequest(ctx: ExecutionContext): any {
    const httpReq = ctx.switchToHttp().getRequest();
    if (httpReq?.headers) return httpReq;
    try {
      const req = McpExecutionContext.create(ctx).getRequest();
      if (req) return req;
    } catch {
      // fall through
    }
    return httpReq;
  }
}
