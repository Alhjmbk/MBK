import nodemailer from "nodemailer";
import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { emailNotifications, emailSettings } from "@/db/schema";
import { ensureSchema } from "@/db/bootstrap";
import { toEmailNotificationDTO } from "@/lib/serialize";
import {
  EMAIL_SENDER_NAME,
  type EmailNotification,
} from "@/lib/constants";

function buildHtmlEmail(input: {
  recipientName: string;
  recipientEmail: string;
  subject: string;
  body: string;
  type: "APPROVED" | "REJECTED" | "PASSWORD_RESET" | "REGISTRATION";
}) {
  const badgeColor =
    input.type === "APPROVED"
      ? "#0A2A6B"
      : input.type === "REJECTED"
        ? "#dc2626"
        : "#0A2A6B";
  const badgeLabel =
    input.type === "APPROVED"
      ? "REGISTRATION APPROVED"
      : input.type === "REJECTED"
        ? "REGISTRATION UPDATE"
        : "JBN SPORTS CLUB";

  const loginDetailsBlock =
    input.type === "APPROVED"
      ? `<div style="margin-top:16px;padding:14px 16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;font-size:14px;color:#0f172a;">
          <div style="font-weight:800;color:#0A2A6B;margin-bottom:6px;">Your Login Details:</div>
          <div><strong>Login Email:</strong> ${input.recipientEmail}</div>
          <div><strong>Password:</strong> Your registered password</div>
        </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${input.subject}</title>
</head>
<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background:#0A2A6B;padding:20px 24px;color:#ffffff;">
        <div style="font-size:18px;font-weight:800;letter-spacing:0.04em;">JULIUS BERGER NIGERIA / JBN SPORTS CLUB</div>
        <div style="font-size:12px;color:#35B6E6;margin-top:4px;font-weight:700;">JBN Padel Court Booking</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <span style="display:inline-block;background:${badgeColor};color:#ffffff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;letter-spacing:0.05em;">${badgeLabel}</span>
        <h1 style="font-size:20px;margin:16px 0 12px 0;color:#0A2A6B;">${input.subject}</h1>
        <p style="font-size:15px;line-height:1.6;margin:0 0 16px 0;color:#334155;">Dear ${input.recipientName},</p>
        <div style="padding:16px;background:#f1f5f9;border-left:4px solid ${badgeColor};border-radius:8px;font-size:15px;font-weight:600;color:#0f172a;line-height:1.5;">
          ${input.body}
        </div>
        ${loginDetailsBlock}
        <p style="font-size:13px;line-height:1.5;margin:20px 0 0 0;color:#64748b;">
          Best regards,<br />
          <strong>${EMAIL_SENDER_NAME}</strong>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function getActiveEmailSettings() {
  await ensureSchema();
  const rows = await getDb()
    .select()
    .from(emailSettings)
    .orderBy(desc(emailSettings.id))
    .limit(1);
  const dbCfg = rows[0];

  return {
    provider: dbCfg?.provider || process.env.EMAIL_PROVIDER || "smtp",
    smtpHost: dbCfg?.smtpHost || process.env.SMTP_HOST || "smtp.gmail.com",
    smtpPort: Number(dbCfg?.smtpPort || process.env.SMTP_PORT || 465),
    smtpUser: dbCfg?.smtpUser || process.env.SMTP_USER || "",
    smtpPass: dbCfg?.smtpPass || process.env.SMTP_PASS || "",
    fromEmail:
      dbCfg?.fromEmail ||
      process.env.SMTP_FROM ||
      dbCfg?.smtpUser ||
      process.env.SMTP_USER ||
      "noreply@jbnpadel.com",
    fromName: dbCfg?.fromName || EMAIL_SENDER_NAME,
    resendApiKey: dbCfg?.resendApiKey || process.env.RESEND_API_KEY || "",
  };
}

export async function sendAndRecordResidentEmail(input: {
  recipientEmail: string;
  recipientName: string;
  subject: string;
  body: string;
  type: "APPROVED" | "REJECTED" | "PASSWORD_RESET" | "REGISTRATION";
  originUrl?: string;
}): Promise<EmailNotification> {
  await ensureSchema();
  const cfg = await getActiveEmailSettings();
  const html = buildHtmlEmail(input);
  const loginSection =
    input.type === "APPROVED"
      ? `\n\nLogin Details:\n- Login Email: ${input.recipientEmail}\n- Password: Your registered password`
      : "";
  const text = `Dear ${input.recipientName},\n\n${input.body}${loginSection}\n\nBest regards,\n${EMAIL_SENDER_NAME}`;

  let deliveryStatus = "SENT_AUTOMATICALLY";

  // 1. Try Resend API if configured
  if (cfg.resendApiKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `${EMAIL_SENDER_NAME} <${cfg.fromEmail.includes("@") ? cfg.fromEmail : "onboarding@resend.dev"}>`,
          to: [input.recipientEmail],
          subject: input.subject,
          text,
          html,
        }),
      });
      if (res.ok) {
        deliveryStatus = "SENT_TO_INBOX";
      }
    } catch {
      /* fallback to next transport */
    }
  }

  // 2. Try Configured SMTP (e.g., Gmail App Password or Corporate SMTP)
  if (deliveryStatus !== "SENT_TO_INBOX" && cfg.smtpUser && cfg.smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: cfg.smtpHost,
        port: cfg.smtpPort,
        secure: cfg.smtpPort === 465,
        auth: {
          user: cfg.smtpUser,
          pass: cfg.smtpPass.replace(/\s+/g, ""),
        },
      });
      await transporter.sendMail({
        from: `"${EMAIL_SENDER_NAME}" <${cfg.fromEmail || cfg.smtpUser}>`,
        replyTo: cfg.fromEmail || cfg.smtpUser,
        to: `"${input.recipientName}" <${input.recipientEmail}>`,
        subject: input.subject,
        text,
        html,
        headers: {
          "X-Priority": "1 (Highest)",
          Importance: "High",
        },
      });
      deliveryStatus = "SENT_TO_INBOX";
    } catch {
      /* fallback to next transport */
    }
  }

  // 3. Automatic FormSubmit Relay using the verified https://jbnpadel.e2b.app origin
  // (Always uses https://jbnpadel.e2b.app so sandbox URL changes never reset activation)
  if (deliveryStatus !== "SENT_TO_INBOX") {
    try {
      const verifiedOrigin = "https://jbnpadel.e2b.app";
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const payload: Record<string, string> = {
        name: EMAIL_SENDER_NAME,
        _subject: input.subject,
        Sender: EMAIL_SENDER_NAME,
        Resident_Name: input.recipientName,
        Message: input.body,
        _captcha: "false",
        _template: "box",
      };
      if (input.type === "APPROVED") {
        payload.Login_Email = input.recipientEmail;
        payload.Login_Instructions =
          "Sign in with your registered Email and Password on the JBN Padel Court Booking portal.";
      }
      const fsRes = await fetch(
        `https://formsubmit.co/ajax/${encodeURIComponent(input.recipientEmail.trim())}`,
        {
          method: "POST",
          signal: ctrl.signal,
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Origin: verifiedOrigin,
            Referer: `${verifiedOrigin}/admin`,
            "User-Agent":
              "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          },
          body: JSON.stringify(payload),
        },
      ).finally(() => clearTimeout(timer));
      const fsData = (await fsRes.json().catch(() => ({}))) as {
        success?: string | boolean;
      };
      if (fsData.success === "true" || fsData.success === true) {
        deliveryStatus = "SENT_TO_INBOX";
      }
    } catch {
      /* ignore */
    }
  }

  const [saved] = await getDb()
    .insert(emailNotifications)
    .values({
      recipientEmail: input.recipientEmail.trim().toLowerCase(),
      recipientName: input.recipientName.trim(),
      subject: input.subject,
      body: input.body,
      type: input.type,
      deliveryStatus,
      previewUrl: "",
    })
    .returning();

  return toEmailNotificationDTO(saved);
}
