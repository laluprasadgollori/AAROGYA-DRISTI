import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import en from '../i18n/locales/en.json' with { type: 'json' };
import te from '../i18n/locales/te.json' with { type: 'json' };

let transporter;

function getTransporter() {
  if (!env.SMTP_HOST || !env.SMTP_PORT || !env.SMTP_FROM) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth:
        env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  return transporter;
}

export async function sendPasswordResetEmail(email, token) {
  const mailTransport = getTransporter();
  if (!mailTransport) return false;

  const resetUrl = new URL('/reset-password', env.CLIENT_URL);
  resetUrl.searchParams.set('token', token);
  await mailTransport.sendMail({
    from: env.SMTP_FROM,
    to: email,
    subject: `${en.passwordResetSubject} / ${te.passwordResetSubject}`,
    text: [
      en.passwordResetIntro,
      `${resetUrl}`,
      en.passwordResetExpiry,
      '',
      te.passwordResetIntro,
      `${resetUrl}`,
      te.passwordResetExpiry,
    ].join('\n'),
  });
  return true;
}
