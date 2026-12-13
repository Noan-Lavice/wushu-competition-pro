import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import { SESSION_COOKIE_NAME } from '@wcp/shared';
import type { AuthUserDto, LoginResponseDto, SessionDto } from '@wcp/types';
import {
  type ChangePasswordInput,
  changePasswordSchema,
  type LoginInput,
  loginSchema,
} from '@wcp/validation';
import type { CookieOptions, Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { SlidingWindowRateLimiter } from '../common/rate-limiter.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import type { AuthContext } from './auth.types.js';
import { AllowWhilePasswordChangeRequired, CurrentAuth, Public, ReqMeta } from './decorators.js';
import { SessionsService } from './sessions.service.js';

@Controller('auth')
export class AuthController {
  private readonly loginLimiter: SlidingWindowRateLimiter;

  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.loginLimiter = new SlidingWindowRateLimiter(config.login.rateLimitPerMinute, 60_000);
  }

  /** Cookie « Secure » quand la connexion est en HTTPS (certificat local) ou si la configuration l'impose. */
  private cookieOptions(secureRequest = false): CookieOptions {
    return {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.session.cookieSecure || secureRequest,
      path: '/',
      maxAge: this.config.session.absoluteTimeoutMs,
    };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    if (!this.loginLimiter.hit(meta.ip ?? 'inconnu')) {
      throw new HttpException(
        'Trop de tentatives de connexion depuis cet appareil. Patientez une minute.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const { response, token } = await this.auth.login(body, meta);
    if (body.client === 'web') {
      res.cookie(SESSION_COOKIE_NAME, token, this.cookieOptions(res.req.secure));
    }
    return response;
  }

  @AllowWhilePasswordChangeRequired()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @CurrentAuth() auth: AuthContext,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(auth, meta);
    res.clearCookie(SESSION_COOKIE_NAME, { ...this.cookieOptions(res.req.secure), maxAge: undefined });
  }

  @AllowWhilePasswordChangeRequired()
  @Get('me')
  me(@CurrentAuth() auth: AuthContext): Promise<AuthUserDto> {
    return this.auth.me(auth);
  }

  @AllowWhilePasswordChangeRequired()
  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.auth.changePassword(auth, body, meta);
  }

  @Get('sessions')
  mySessions(@CurrentAuth() auth: AuthContext): Promise<SessionDto[]> {
    return this.sessions.listActiveForUser(auth.user.id, auth.session.id);
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeMySession(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    const session = await this.prisma.db.session.findFirst({ where: { id, userId: auth.user.id } });
    if (!session) throw new NotFoundException('Session introuvable');
    await this.sessions.revoke(id, 'REVOKED_BY_OWNER');
  }
}
