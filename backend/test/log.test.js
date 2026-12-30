const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const pug = require("pug");
const { toRow } = require("../logView");

const render = (locals) =>
  pug.renderFile(path.join(__dirname, "../views/log.pug"), {
    limit: 100,
    ...locals,
  });

test("shows generated picks", () => {
  const row = toRow({
    operation: "Gen QP",
    qp: { longName: "Powerball", padding: true, qp: [{ numbers: [1, 20], pball: 6 }] },
    message: "OK",
    ip: "192.0.2.1",
    timestamp: new Date("2026-07-04T16:00:00Z"),
  });
  assert.match(row.time, /^7\/4\/26, 12:00:00\sPM$/); // Eastern time
  assert.equal(row.game, "Powerball");
  assert.deepEqual(row.picks, ["01 20 + 06"]);
  assert.equal(row.ok, true);
});

test("shows emails and failures", () => {
  const row = toRow({
    operation: "Send Email",
    email: "a@example.com",
    quickPicks: { longName: "Pick 3 (FL)", padding: false, qp: [{ numbers: [0, 0, 7] }] },
    message: "Captcha not validated",
  });
  assert.equal(row.email, "a@example.com");
  assert.deepEqual(row.picks, ["0 0 7"]);
  assert.equal(row.ok, false);
});

test("copes with old or incomplete entries", () => {
  const entries = [{}, { qp: null }, { qp: { qp: [null, {}] }, timestamp: "junk" }];
  const html = render({ rows: entries.map(toRow) });
  assert.doesNotMatch(html, /undefined|NaN|Invalid Date/);
});

test("shows what visitors sent as plain text", () => {
  const attack = "<script>alert(1)</script>";
  const html = render({ rows: [toRow({ message: attack, ip: attack })] });
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /&lt;script&gt;/);
});

test("handles an empty log and an unavailable database", () => {
  assert.match(render({ rows: [] }), /No log entries yet/);
  assert.match(render({ error: "The log is not available" }), /alert-danger/);
});
