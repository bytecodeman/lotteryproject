const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validateEmail,
  validateQuickPicks,
  createLimiter,
} = require("../sendGuard");
const { convertToHTML, convertToText } = require("../quickPicksToEmail");

const picks = (changes) => ({
  longName: "Powerball",
  qp: [{ numbers: [1, 2, 3, 4, 50], pball: 6 }],
  ...changes,
});

test("accepts one ordinary address", () => {
  for (const email of ["a@example.com", "first.last+tag@mail.example.org"]) {
    assert.equal(validateEmail(email), email);
  }
});

test("refuses anything that isn't one plain address", () => {
  for (const email of [
    undefined,
    "",
    "nobody",
    "a@example",
    "a@example.com,b@example.com",
    "a@example.com\nBcc: b@example.com",
    "Name <a@example.com>",
    ["a@example.com"],
    "a".repeat(250) + "@example.com",
  ]) {
    assert.throws(() => validateEmail(email), String(email));
  }
});

test("rebuilds the picks without anything extra the caller sent", () => {
  const clean = validateQuickPicks(picks({ padding: "x", note: "spam" }));
  assert.deepEqual(clean, {
    longName: "Powerball",
    padding: true,
    qp: [{ numbers: [1, 2, 3, 4, 50], pball: 6 }],
  });
});

test("refuses altered picks", () => {
  const pick = { numbers: [1, 2, 3, 4, 5], pball: 6 };
  for (const bad of [
    undefined,
    picks({ longName: "Buy now" }),
    picks({ qp: [] }),
    picks({ qp: Array(26).fill(pick) }),
    picks({ qp: [{ ...pick, numbers: [1, 2, 3, 4] }] }),
    picks({ qp: [{ ...pick, numbers: [1, 2, 3, 4, 70] }] }),
    picks({ qp: [{ ...pick, numbers: [1, 2, 3, 4, "<b>5</b>"] }] }),
    picks({ qp: [{ ...pick, pball: 27 }] }),
    picks({ qp: [{ numbers: pick.numbers }] }),
  ]) {
    assert.throws(() => validateQuickPicks(bad), JSON.stringify(bad));
  }
});

test("accepts custom games only within the generator's limits", () => {
  const custom = (qp) => ({ longName: "Custom Game", padding: true, qp });
  const clean = validateQuickPicks({
    ...custom([{ numbers: [5, 5, 999], pball: 0 }]),
    rules: "<b>spam</b>",
  });
  assert.deepEqual(clean, custom([{ numbers: [5, 5, 999], pball: 0 }]));
  assert.match(convertToText(clean), /05 05 999 pball: 00/);

  for (const bad of [
    undefined,
    [],
    [{}],
    [{ numbers: [] }],
    [{ numbers: Array(21).fill(1) }],
    [{ numbers: [1000] }],
    [{ numbers: ["spam"] }],
    [{ numbers: [1], pball: "spam" }],
    [{ numbers: [1, 2] }, { numbers: [1] }],
  ]) {
    assert.throws(() => validateQuickPicks(custom(bad)), JSON.stringify(bad));
  }
});

test("writes the email as text and HTML", () => {
  const clean = validateQuickPicks(picks());
  const text = convertToText(clean);
  assert.match(text, /Here are your Powerball numbers/);
  assert.match(text, /01 02 03 04 50 pball: 06/);

  const html = convertToHTML(clean);
  assert.equal(typeof html, "string");
  assert.match(html, /Here are your Powerball numbers/);
  for (const n of ["01", "50", "06"]) assert.ok(html.includes(n), n);
  assert.doesNotMatch(html, /\$\{|undefined/);
});

test("the limiter allows max calls per caller, then recovers", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const allow = createLimiter({ max: 2, windowMs: 1000 });
  assert.deepEqual([allow("a"), allow("a"), allow("a")], [true, true, false]);
  assert.equal(allow("b"), true);
  t.mock.timers.tick(1000);
  assert.equal(allow("a"), true);
});
