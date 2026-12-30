// Turns log entries into rows for views/log.pug. Entries may be old or
// incomplete, so nothing here assumes a field exists.
const TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  dateStyle: "short",
  timeStyle: "medium",
  timeZone: "America/New_York",
});

const SUCCESS = ["OK", "Message Sent", "Asked for details"];

function formatTime(timestamp) {
  const date = new Date(timestamp ?? NaN);
  return Number.isNaN(date.getTime()) ? "" : TIME_FORMAT.format(date);
}

function formatPick(pick, padding) {
  const show = (n) => (padding ? String(n).padStart(2, "0") : String(n));
  const numbers = Array.isArray(pick?.numbers) ? pick.numbers : [];
  const text = numbers.map(show).join(" ");
  return pick?.pball == null ? text : `${text} + ${show(pick.pball)}`;
}

function toRow(entry) {
  // Generated picks are stored as qp, emailed ones as quickPicks
  const result = entry.qp ?? entry.quickPicks;
  const picks = Array.isArray(result?.qp) ? result.qp : [];
  return {
    time: formatTime(entry.timestamp),
    operation: entry.operation ?? "",
    game: result?.longName ?? "",
    // What a visitor typed for a custom game, and what they were asked
    description: entry.description ?? "",
    question: entry.question ?? "",
    picks: picks.map((pick) => formatPick(pick, result.padding)),
    email: entry.email ?? "",
    ok: SUCCESS.includes(entry.message),
    message: entry.message ?? "",
    ip: entry.ip ?? "",
  };
}

module.exports = { toRow };
