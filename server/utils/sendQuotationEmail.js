import nodemailer from "nodemailer";

const LOOPBACK_SINK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "mailpit"]);

export class EmailDeliveryDisabledError extends Error {
  constructor() {
    super("Email delivery is disabled in local/demo mode.");
    this.name = "EmailDeliveryDisabledError";
  }
}

export function isAllowedLocalEmailSink(sinkUrl) {
  if (typeof sinkUrl !== "string" || !sinkUrl.trim()) return false;
  try {
    const parsed = new URL(sinkUrl);
    const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return parsed.protocol === "smtp:"
      && LOOPBACK_SINK_HOSTS.has(hostname)
      && !parsed.username
      && !parsed.password;
  } catch {
    return false;
  }
}

export function createQuotationEmailSender({
  env = process.env,
  createTransport = nodemailer.createTransport,
} = {}) {
  return async function sendQuotationEmail({ to, subject, text, attachmentPath }) {
    let transporter;
    let from;

    if (env.EMAIL_DELIVERY_MODE === "sink" && isAllowedLocalEmailSink(env.EMAIL_SINK_URL)) {
      transporter = createTransport(env.EMAIL_SINK_URL);
      from = env.EMAIL_SINK_FROM || "packerspro-demo@localhost";
    } else if (env.APP_ENV?.trim().toLowerCase() === "production") {
      if (!env.EMAIL_USER || !env.EMAIL_PASS) throw new EmailDeliveryDisabledError();
      transporter = createTransport({
        service: "gmail",
        auth: { user: env.EMAIL_USER, pass: env.EMAIL_PASS },
      });
      from = env.EMAIL_USER;
    } else {
      throw new EmailDeliveryDisabledError();
    }

    await transporter.sendMail({
      from,
      to,
      subject,
      text,
      attachments: [
        {
          filename: "Quotation.pdf",
          path: attachmentPath,
        },
      ],
    });
  };
}

const sendWithConfiguredTransport = createQuotationEmailSender();

export async function sendQuotationEmail(message) {
  return sendWithConfiguredTransport(message);
}
