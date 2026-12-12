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
    // App passwords are shown as "abcd efgh ijkl mnop"; Gmail wants them without spaces.
    auth: { user: process.env.GMAIL_USER!.trim(), pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s+/g, "") },
  });
  const from = `${process.env.MAIL_FROM_NAME ?? "YOGA Accounts"} <${process.env.GMAIL_USER!.trim()}>`;
  await transport.sendMail({ from, to, subject, text });
  return true;
}
