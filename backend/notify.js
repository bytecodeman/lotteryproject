const mailer = require("./mailer");
const { createLimiter } = require("./sendGuard");
const { convertToText } = require("./quickPicksToEmail");

// Anyone can call the API, so this keeps a script from flooding the mailbox.
// Picks past the limit are still generated and logged.
const allowNotification = createLimiter({ max: 100, windowMs: 60 * 60 * 1000 });

// Tells NOTIFICATION_EMAIL that picks were generated. Never throws or rejects:
// a mail problem must not break the app.
async function notifyPicksGenerated(quickPicks, ip) {
  const to = process.env.NOTIFICATION_EMAIL;
  if (!to || quickPicks.qp.length === 0 || !allowNotification("all")) return;
  try {
    await mailer.sendEmail({
      from: process.env.EMAIL,
      to,
      subject: `Quick Picks generated: ${quickPicks.longName}`,
      text: `IP address: ${ip}\n\n${convertToText(quickPicks)}`,
    });
  } catch (error) {
    console.error("Could not send notification:", error.message);
  }
}

module.exports = { notifyPicksGenerated };
