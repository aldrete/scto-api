import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'node:crypto';
import { PrismaService } from './prisma.service.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';

// Identity/role always comes from the verified server-side admin session.
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()])) {
      return true;
    }
    const req = ctx.switchToHttp().getRequest();
    const token = this.extractToken(req);
    if (!token) throw new UnauthorizedException('Authentication required');

    const sessionHash = createHash('sha256').update(token).digest('hex');
    const session = await this.prisma.adminSession.findUnique({
      where: { sessionHash },
      include: { adminUser: true },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.adminUser.isActive) {
      throw new UnauthorizedException('Invalid or expired session');
    }
    req.adminSession = {
      id: session.id,
      userId: session.adminUserId,
      role: session.adminUser.role,
      email: session.adminUser.email,
    };
    return true;
  }

  private extractToken(req: any): string | null {
    const auth = String(req.headers?.authorization || '');
    if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
    const rawCookie = String(req.headers?.cookie || '');
    const match = rawCookie.match(/(?:^|;\s*)scto_session=([^;]+)/);
    if (match) return decodeURIComponent(match[1]);
    return null;
  }
}
