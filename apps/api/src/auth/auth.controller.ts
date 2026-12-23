import { Body, Controller, Delete, Get, Header, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { clientIp } from '../common/client-ip';
import { LoginDto, RefreshDto, ChangePasswordDto } from './dto/login.dto';
import { AuthService } from './auth.service';
import { SessionAuthGuard, AuthenticatedRequest } from './guards/session-auth.guard';

const COOKIE_NAME = 'motobas_session';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // The body carries the CSRF token and, for a native client, the session token itself, so no cache may keep it.
  @Post('login')
  @Header('Cache-Control', 'no-store')
  async login(@Body() body: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const mobile = req.get('x-client-type') === 'mobile';
    const session = await this.auth.login(body.identifier, body.password, mobile, clientIp(req));
    const csrfToken = randomBytes(32).toString('base64url');
    res.cookie('motobas_csrf', csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1',
      expires: session.expiresAt,
    });
    res.cookie(COOKIE_NAME, session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1',
      expires: session.expiresAt,
    });
    // The CSRF token is also returned in the body: a SPA on another origin/path cannot read the API-scoped cookie.
    return {
      user: session.user,
      expiresAt: session.expiresAt.toISOString(),
      csrfToken, // Native apps send `X-Client-Type: mobile` and get the session token to use as `Authorization: Bearer`. Browsers never get it (stays HttpOnly).
      ...(mobile ? { accessToken: session.token, refreshToken: (session as { refreshToken?: string }).refreshToken } : {}),
    };
  }

  /** Native clients only (body token, no cookies). Rotates the refresh token. */
  @Post('refresh')
  @Header('Cache-Control', 'no-store')
  async refresh(@Body() body: RefreshDto) {
    const s = await this.auth.refresh(body.refreshToken);
    return { accessToken: s.token, refreshToken: s.refreshToken, expiresAt: s.expiresAt.toISOString() };
  }

  // Same reason as login: the CSRF token is in the body, so nothing in front of the API may keep it.
  @UseGuards(SessionAuthGuard)
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: AuthenticatedRequest) {
    // csrfToken lets a page reload restore the session: the cookie is HttpOnly-free but API-path scoped, so the SPA cannot read it itself.
    return { user: req.authUser, csrfToken: (req as unknown as { cookies?: Record<string, string> }).cookies?.motobas_csrf ?? null };
  }

  @UseGuards(SessionAuthGuard)
  @Post('change-password')
  changePassword(@Req() req: AuthenticatedRequest, @Body() body: ChangePasswordDto) {
    const token =
      (req.cookies?.[COOKIE_NAME] as string | undefined) ?? /^Bearer (\S+)$/.exec((req as Request).get('authorization') ?? '')?.[1];
    return this.auth.changePassword(req.authUser!.id, body.currentPassword, body.newPassword, token);
  }

  /** What deleting this account would do, so the app can say it before it happens. */
  @UseGuards(SessionAuthGuard)
  @Get('account/deletion-impact')
  @Header('Cache-Control', 'no-store')
  deletionImpact(@Req() req: AuthenticatedRequest) {
    return this.auth.deletionImpact(req.authUser!.id);
  }

  /**
   * The staff member deletes their own account. Bearer clients (the app) are the target; a browser call carries the
   * session cookie and is therefore behind the CSRF check in main.ts like every other unsafe method.
   */
  @UseGuards(SessionAuthGuard)
  @Delete('account')
  @Header('Cache-Control', 'no-store')
  async deleteAccount(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.deleteAccount(req.authUser!.id);
    res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/v1' });
    res.clearCookie('motobas_csrf', { httpOnly: false, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/v1' });
    return result;
  }

  @Post('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const bearer = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
    const token = (req.cookies?.[COOKIE_NAME] as string | undefined) ?? bearer;
    const bodyRefresh =
      typeof (req.body as { refreshToken?: unknown } | undefined)?.refreshToken === 'string'
        ? (req.body as { refreshToken: string }).refreshToken
        : undefined;
    if (token) await this.auth.logout(token, bodyRefresh);
    else if (bodyRefresh) await this.auth.logoutByRefresh(bodyRefresh);
    res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/v1' });
    res.clearCookie('motobas_csrf', { httpOnly: false, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/v1' });
    return { success: true };
  }
}
