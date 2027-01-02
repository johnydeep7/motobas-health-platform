import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createHash, randomInt } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PatientMailerService } from '../messaging/patient-mailer.service';

const CODE_TTL_MS = 15 * 60_000;
const MAX_ATTEMPTS = 5;
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * «تأكيد البريد»: six digits sent to the address the account was opened with, and the date it was confirmed written on
 * the user row. The same mailer the patient codes use (Brevo SMTP, free); when it is off the call says so and nothing
 * else changes — a missing key never blocks a signup.
 */
@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: PatientMailerService,
  ) {}

  async send(email: string): Promise<{ sent: boolean }> {
    const address = email.trim().toLowerCase();
    if (!address.includes('@')) throw new BadRequestException('الإيميل مش صحيح.');
    const user = await this.prisma.user.findFirst({ where: { email: address }, select: { id: true } });
    if (!user) throw new BadRequestException('مفيش حساب بالإيميل ده.');
    if (!this.mailer.enabled) return { sent: false };
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.emailVerificationCode.create({
      data: { email: address, codeHash: sha256(code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
    });
    try {
      await this.mailer.sendCode(address, code, 'تأكيد إيميلك عند ميعاد');
    } catch (e) {
      this.logger.warn(`verification mail not sent: ${(e as Error).message}`);
      return { sent: false };
    }
    return { sent: true };
  }

  async confirm(email: string, code: string): Promise<{ verified: boolean }> {
    const address = email.trim().toLowerCase();
    const row = await this.prisma.emailVerificationCode.findFirst({
      where: { email: address, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!row || row.expiresAt.getTime() < Date.now() || row.attempts >= MAX_ATTEMPTS) {
      throw new BadRequestException('الكود انتهى. اطلب كود جديد.');
    }
    if (row.codeHash !== sha256(code.trim())) {
      await this.prisma.emailVerificationCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
      throw new BadRequestException('الكود مش صحيح.');
    }
    await this.prisma.$transaction([
      this.prisma.emailVerificationCode.update({ where: { id: row.id }, data: { consumedAt: new Date() } }),
      this.prisma.user.updateMany({ where: { email: address }, data: { emailVerifiedAt: new Date() } }),
    ]);
    return { verified: true };
  }
}
