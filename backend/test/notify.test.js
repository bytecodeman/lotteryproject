const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const mailer = require("../mailer");
const { notifyPicksGenerated } = require("../notify");

const picks = {
  longName: "Powerball",
  padding: true,
  qp: [{ numbers: [1, 2, 3, 4, 50], pball: 6 }],
};
let sent;

beforeEach((t) => {
  process.env.NOTIFICATION_EMAIL = "owner@example.com";
  sent = [];
  // Replaces the real mailer, so nothing is ever sent
  t.mock.method(mailer, "sendEmail", async (email) => sent.push(email));
});

afterEach(() => delete process.env.NOTIFICATION_EMAIL);

test("sends the picks to NOTIFICATION_EMAIL", async () => {
  await notifyPicksGenerated(picks, "192.0.2.1");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "owner@example.com");
  assert.match(sent[0].subject, /Powerball/);
  assert.match(sent[0].text, /192\.0\.2\.1[^]*01 02 03 04 50 pball: 06/);
});

test("sends nothing without an address or picks", async () => {
  await notifyPicksGenerated({ ...picks, qp: [] }, "192.0.2.1");
  delete process.env.NOTIFICATION_EMAIL;
  await notifyPicksGenerated(picks, "192.0.2.1");
  assert.equal(sent.length, 0);
});

test("a mail problem doesn't reach the caller", async (t) => {
  t.mock.method(console, "error", () => {});
  t.mock.method(mailer, "sendEmail", async () => {
    throw new Error("mail server down");
  });
  await notifyPicksGenerated(picks, "192.0.2.1");
});

test("stops at 100 notifications an hour", async () => {
  for (let i = 0; i < 150; i++) await notifyPicksGenerated(picks, "192.0.2.1");
  assert.ok(sent.length > 0 && sent.length <= 100, String(sent.length));
});
