import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MessagingProvider, RecipientNotReachableError } from './messaging.provider';
import { TelegramService } from './telegram.service';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
export const OTP_TTL_MS = 10 * 60_000;
export const OTP_TOKEN_TTL_MS = 15 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_GAP_MS = 60_000;
export const OTP_MAX_PER_WINDOW = 4; // per phone per 30 minutes

export const otpRequired = () => (process.env.OTP_REQUIRED ?? 'true') !== 'false';
const otpSecret = () => {
  const v = process.env.OTP_SECRET;
  if (v) return v;
  if (process.env.NODE_ENV === 'production') throw new Error('OTP_SECRET is required in production');
  return 'dev-only-secret';
};
const codeHash = (phone: string, code: string) => sha(`${otpSecret()}:${phone}:${code}`);

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly provider: MessagingProvider,
    private readonly telegram: TelegramService,
  ) {}

  async request(phone: string) {
    const now = Date.now();
    const recent = await this.prisma.phoneVerification.findMany({
      where: { phone, createdAt: { gt: new Date(now - 30 * 60_000) } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (recent.length >= OTP_MAX_PER_WINDOW || (recent[0] && now - recent[0].createdAt.getTime() < OTP_RESEND_GAP_MS))
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: 'OTP_TOO_MANY_REQUESTS',
          message: 'Too many verification requests; wait and retry',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const row = await this.prisma.phoneVerification.create({
      data: { phone, codeHash: codeHash(phone, code), expiresAt: new Date(now + OTP_TTL_MS) },
    });
    try {
      await this.provider.send({
        to: phone,
        channel: 'WHATSAPP',
        kind: 'OTP',
        text: `رمز التحقق الخاص بك في مطوبس: ${code}. صالح 10 دقائق. لا تشاركه مع أحد.`,
      });
    } catch (e) {
      await this.prisma.phoneVerification.delete({ where: { id: row.id } });
      // Any channel's "this patient cannot be reached" answer, not only Telegram's: the caller must not have to know
      // which channel is configured, or adding the next channel breaks this code.
      if (e instanceof RecipientNotReachableError)
        throw new ConflictException({
          // The site and the app already read this code and the bot link, so the one channel that exists keeps its answer.
          ...(e.provider === 'telegram'
            ? {
                code: 'TELEGRAM_NOT_LINKED',
                message: 'Open the Telegram bot and share your phone number first, then request the code again',
                botUrl: this.telegram.botUrl,
              }
            : { code: 'RECIPIENT_NOT_REACHABLE', message: e.message }),
        });
      throw new ServiceUnavailableException({ code: 'OTP_SEND_FAILED', message: 'Could not send the verification code; try again later' });
    }
    return { sent: true, expiresInSeconds: OTP_TTL_MS / 1000 };
  }

  async verify(phone: string, code: string) {
    const now = new Date();
    const row = await this.prisma.phoneVerification.findFirst({
      where: { phone, verifiedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
    });
    if (!row || row.attempts >= OTP_MAX_ATTEMPTS)
      throw new UnauthorizedException({ code: 'OTP_INVALID_CODE', message: 'Invalid or expired verification code' });
    // Count the attempt first (atomic) so parallel guesses cannot exceed the limit.
    const counted = await this.prisma.phoneVerification.updateMany({
      where: { id: row.id, attempts: { lt: OTP_MAX_ATTEMPTS }, verifiedAt: null },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count !== 1) throw new UnauthorizedException({ code: 'OTP_INVALID_CODE', message: 'Invalid or expired verification code' });
    const a = Buffer.from(codeHash(phone, code), 'hex');
    const b = Buffer.from(row.codeHash, 'hex');
    if (a.length !== b.length || !timingSafeEqual(a, b))
      throw new UnauthorizedException({ code: 'OTP_INVALID_CODE', message: 'Invalid or expired verification code' });
    const token = randomBytes(32).toString('base64url');
    const done = await this.prisma.phoneVerification.updateMany({
      where: { id: row.id, verifiedAt: null },
      data: { verifiedAt: now, tokenHash: sha(token), tokenExpiresAt: new Date(now.getTime() + OTP_TOKEN_TTL_MS) },
    });
    if (done.count !== 1) throw new UnauthorizedException({ code: 'OTP_INVALID_CODE', message: 'Invalid or expired verification code' });
    return { verificationToken: token, expiresInSeconds: OTP_TOKEN_TTL_MS / 1000 };
  }

  /** Consume a verification token for this phone inside the booking transaction. Rolls back with it. */
  async consume(tx: Prisma.TransactionClient, phone: string, token: string | undefined) {
    if (!token)
      throw new BadRequestException({ code: 'OTP_TOKEN_REQUIRED', message: 'Phone verification is required (verificationToken)' });
    const used = await tx.phoneVerification.updateMany({
      where: { phone, tokenHash: sha(token), consumedAt: null, tokenExpiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    if (used.count !== 1)
      throw new UnauthorizedException({ code: 'OTP_TOKEN_USED', message: 'Phone verification is invalid, expired or already used' });
  }
}
