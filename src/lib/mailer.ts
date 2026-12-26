import nodemailer, { type Transporter } from "nodemailer";

let transport: Transporter | null = null;

export function mailConfigured(): boolean {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

// App passwords are shown as "abcd efgh ijkl mnop"; Gmail wants them without spaces or quotes.
function gmailCreds() {
  const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["']|["']$/g, "");
  return { user: clean(process.env.GMAIL_USER).toLowerCase(), pass: clean(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, "") };
}

/** The address emails come from. */
export function mailAddress(): string {
  return gmailCreds().user || "yoga@example.com";
}

/** Sends through the community Gmail (free, about 500 emails a day). Logs instead when not configured. */
export async function sendMail(to: string, subject: string, text: string, invite?: { method: "REQUEST" | "CANCEL"; content: string }): Promise<boolean> {
  if (!mailConfigured()) {
    console.log(`[mail disabled] to=${to} subject=${subject}\n${text}`);
    return false;
  }
  const { user, pass } = gmailCreds();
  // Timeouts so a slow or unreachable mail server fails in seconds instead of minutes.
  transport ??= nodemailer.createTransport({
    service: "gmail", auth: { user, pass },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  const from = `${process.env.MAIL_FROM_NAME ?? "YOGA Accounts"} <${user}>`;
  try {
    await transport.sendMail({ from, to, subject, text, ...(invite && { icalEvent: { method: invite.method, content: invite.content, filename: "service.ics" } }) });
  } catch (e) {
    // Safe hints only (never the password itself) to help fix a rejected login.
    console.error(`gmail send failed: user="${user}" passwordLength=${pass.length} (should be 16)`);
    transport = null;
    throw e;
  }
  return true;
}
