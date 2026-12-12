import nodemailer from "nodemailer";

// SMTP connection. Locally this is Mailpit (docker-compose), which catches every email and
// shows it at http://localhost:8025 instead of delivering it, so nobody real gets test mail.
// shortcut: no SMTP login/TLS options yet; add SMTP_USER/SMTP_PASS + secure when using a real provider.
const transport = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT),
  secure: false,
});

export const sendMail = (message) => transport.sendMail({ from: process.env.MAIL_FROM, ...message });
