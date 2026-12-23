import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import type SMTPTransport from 'nodemailer/lib/smtp-transport';

/**
 * The one email the platform sends: six digits that open a patient's file on a new device, or link an address to it.
 *
 * Brevo's free tier carries it (300 messages a day, permanently free), over SMTP with nodemailer, which is free and is
 * what a Node project already uses for this. The credentials live in the vault and in the server's environment — never
 * in the repository — and when they are missing the feature is simply off: the page says so and the clinic path still
 * works, so a missing key can never break booking or a clinic's day.
 *
 * Nothing else is sent through here: no marketing, no reminders (those are in-app), and no email to a number nobody has
 * linked, because this service is only ever handed an address the patient themselves proved.
 */
@Injectable()
export class PatientMailerService {
  private readonly logger = new Logger(PatientMailerService.name);
  private transporter: Transporter | null = null;

  get enabled(): boolean {
    return this.host !== null && this.user !== null && this.pass !== null;
  }

  private get host(): string | null {
    return (process.env.BREVO_SMTP_HOST ?? 'smtp-relay.brevo.com').trim() || null;
  }

  private get user(): string | null {
    return (process.env.BREVO_SMTP_USER ?? '').trim() || null;
  }

  private get pass(): string | null {
    return (process.env.BREVO_SMTP_PASS ?? '').trim() || null;
  }

  private get from(): string {
    return (process.env.MAIL_FROM ?? 'ميعاد <no-reply@miaad.app>').trim();
  }

  private transport(): Transporter {
    if (!this.transporter) {
      // The SMTP options are named explicitly: nodemailer's bare overloads only accept a transport instance.
      const options: SMTPTransport.Options = {
        host: this.host ?? '',
        port: Number(process.env.BREVO_SMTP_PORT ?? 587),
        secure: Number(process.env.BREVO_SMTP_PORT ?? 587) === 465,
        // `enabled` is checked before this transport is ever built, so both are strings here.
        auth: { user: this.user ?? '', pass: this.pass ?? '' },
        // A hung SMTP server must not hold a patient's sign-in open: the code can be asked for again.
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
      };
      this.transporter = nodemailer.createTransport(options);
    }
    return this.transporter;
  }

  /** Six digits, the reason they exist, and how long they last. Plain text and a small HTML part, both Arabic. */
  async sendCode(to: string, code: string, purposeAr: string): Promise<void> {
    if (!this.enabled) throw new Error('mail is not configured');
    const subject = `${purposeAr} — كود ${code}`;
    const text = `${purposeAr}\n\nكودك: ${code}\n\nالكود صالح ١٠ دقايق وبس، ولو مش انت اللي طلبته متعملش بيه حاجة.`;
    const html = `<div dir="rtl" style="font-family:system-ui,Segoe UI,Tahoma,sans-serif;line-height:1.9">
  <p>${escapeHtml(purposeAr)}</p>
  <p style="font-size:28px;letter-spacing:6px;font-weight:700">${code}</p>
  <p style="color:#555">الكود صالح ١٠ دقايق وبس، ولو مش انت اللي طلبته متعملش بيه حاجة.</p>
  <p style="color:#777;font-size:13px">ميعاد — دليل مطوبس الطبي</p>
</div>`;
    await this.transport().sendMail({ from: this.from, to, subject, text, html });
    this.logger.log('a patient code was sent');
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
