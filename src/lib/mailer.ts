import nodemailer, { type Transporter } from "nodemailer";

let transport: Transporter | null = null;

export function mailConfigured(): boolean {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

/** Sends through the community Gmail (free, about 500 emails a day). Logs instead when not configured. */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  if (!mailConfigured()) {
    console.log(`[mail disabled] to=${to} subject=${subject}\n${text}`);
    return false;
  }
  transport ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
  });
  const from = `${process.env.MAIL_FROM_NAME ?? "YOGA Accounts"} <${process.env.GMAIL_USER}>`;
  await transport.sendMail({ from, to, subject, text });
  return true;
}
