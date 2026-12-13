// The "reset your password" email. Only the link changes; the user's name is escaped for the HTML.
const escapeHtml = (v) =>
  String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function passwordResetEmail({ name, link }) {
  return {
    subject: "Reset your TixCore password",
    text: [`Hi ${name},`, "", "Someone (hopefully you) asked to reset your TixCore password.", "Open this link within 30 minutes to choose a new one:", "", link, "", "If it wasn't you, ignore this email: your password stays the same.", "", "TixCore"].join("\n"),
    html: `<p>Hi ${escapeHtml(name)},</p>
<p>Someone (hopefully you) asked to reset your TixCore password. Open this link within 30 minutes to choose a new one:</p>
<p><a href="${escapeHtml(link)}">Reset my password</a></p>
<p>If it wasn't you, ignore this email: your password stays the same.</p>
<p>TixCore</p>`,
  };
}
