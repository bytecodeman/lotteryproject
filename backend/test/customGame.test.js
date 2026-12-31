// A stand-in for the Claude API gives scripted replies, so these tests cost
// nothing. To try the real model, run "node checkCustomGame.js".
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { runCustomGame, generatePicks } = require("../customGame");

const RULES = {
  count: 5,
  numbers: { lowest: 1, highest: 50 },
  repeats_allowed: false,
  has_extra: true,
  extra: { lowest: 1, highest: 10 },
  picks: 3,
};
let api;
let replies;
let requests;

const reply = (name, input, stop_reason = "tool_use") => ({
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: "claude-haiku-5-5",
  content: name ? [{ type: "tool_use", id: "toolu_test", name, input }] : [],
  stop_reason,
  usage: { input_tokens: 100, output_tokens: 10 },
});

before(async () => {
  api = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push(JSON.parse(body));
    const next = replies.shift();
    res.writeHead(next ? 200 : 400, { "Content-Type": "application/json" });
    res.end(JSON.stringify(next ?? { type: "error", error: {} }));
  });
  await new Promise((resolve) => api.listen(0, "127.0.0.1", resolve));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${api.address().port}`;
  process.env.ANTHROPIC_API_KEY = "test-key";
});

after(() => {
  api.closeAllConnections();
  api.close();
});

beforeEach(() => {
  replies = [];
  requests = [];
});

test("draws picks that follow the rules", () => {
  const { longName, rules, qp } = generatePicks(RULES);
  assert.equal(longName, "Custom Game");
  assert.equal(
    rules.replace(/\u2011/g, "-"),
    "5 numbers from 1-50, no repeats, plus 1 extra from 1-10"
  );
  assert.equal(qp.length, 3);
  for (const { numbers, pball } of qp) {
    assert.equal(new Set(numbers).size, 5);
    assert.ok(numbers.every((n) => n >= 1 && n <= 50));
    assert.ok(pball >= 1 && pball <= 10);
  }
});

test("allows repeats and an extra number together", () => {
  const { qp } = generatePicks({
    ...RULES,
    numbers: { lowest: 0, highest: 1 },
    repeats_allowed: true,
    picks: 25,
  });
  assert.equal(qp.length, 25);
  for (const { numbers, pball } of qp) {
    assert.equal(numbers.length, 5);
    assert.ok(numbers.every((n) => n === 0 || n === 1));
    assert.ok(pball >= 1 && pball <= 10);
  }
});

test("refuses rules outside the limits", () => {
  for (const change of [
    { count: 0 },
    { count: 21 },
    { count: 2.5 },
    { picks: 0 },
    { picks: 26 },
    { numbers: { lowest: 1, highest: 1000 } },
    { numbers: { lowest: 9, highest: 3 } },
    { numbers: { lowest: 1, highest: 4 } },
    { numbers: undefined },
    { extra: { lowest: 1, highest: 5000 } },
    // Not stated by the visitor
    { count: null },
    { numbers: { lowest: 1, highest: null } },
    { repeats_allowed: null },
    { has_extra: null },
    { extra: null },
    { picks: null },
  ]) {
    assert.throws(
      () => generatePicks({ ...RULES, ...change }),
      JSON.stringify(change)
    );
  }
});

test("ignores an extra range when there is no extra number", () => {
  const { rules, qp } = generatePicks({ ...RULES, has_extra: false });
  assert.doesNotMatch(rules, /extra/);
  assert.ok(qp.every((e) => e.pball === undefined));
});

test("returns picks when the model has all the rules", async () => {
  replies = [reply("generate_picks", RULES)];
  const { qp, question, tokens } = await runCustomGame("my game");
  assert.equal(qp.qp.length, 3);
  assert.equal(question, undefined);
  assert.deepEqual(tokens, { input: 100, output: 10 });
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].messages, [{ role: "user", content: "my game" }]);
});

test("passes on the model's question", async () => {
  replies = [reply("ask_visitor", { question: "Can numbers repeat?" })];
  const { qp, question } = await runCustomGame("5 numbers");
  assert.equal(qp, undefined);
  assert.equal(question, "Can numbers repeat?");
});

test("tells the model when the rules are impossible", async () => {
  replies = [
    reply("generate_picks", { ...RULES, count: 10, numbers: { lowest: 1, highest: 5 } }),
    reply("ask_visitor", { question: "Only 5 numbers to choose from." }),
  ];
  const { question, tokens } = await runCustomGame("10 from 5");
  assert.equal(question, "Only 5 numbers to choose from.");
  assert.equal(tokens.input, 200);
  const result = requests[1].messages[2].content[0];
  assert.equal(result.is_error, true);
  assert.match(result.content, /only 5 different numbers/);
});

test("asks instead of guessing when something isn't stated", async () => {
  replies = [
    reply("generate_picks", { ...RULES, repeats_allowed: null, picks: null }),
    reply("ask_visitor", { question: "Repeats? How many picks?" }),
  ];
  const { qp } = await runCustomGame("5 numbers up to 50, extra up to 10");
  assert.equal(qp, undefined);
  assert.match(
    requests[1].messages[2].content[0].content,
    /not stated whether numbers can repeat, or how many picks/
  );
});

test("gives up politely instead of looping", async () => {
  replies = Array(9).fill(reply("generate_picks", { ...RULES, picks: 500 }));
  const { qp, question } = await runCustomGame("500 picks");
  assert.equal(qp, undefined);
  assert.match(question, /Sorry/);
  assert.equal(requests.length, 3);
});

test("ignores a reply that stopped early", async () => {
  for (const reason of ["max_tokens", "refusal"]) {
    replies = [reply("generate_picks", RULES, reason)];
    const { qp, question } = await runCustomGame("my game");
    assert.equal(qp, undefined);
    assert.match(question, /Sorry/);
  }
});

test("reports an API failure", async () => {
  await assert.rejects(runCustomGame("my game"));
});

test("gives up when Claude takes too long", async () => {
  // Accepts the request but never answers
  const normal = api.listeners("request")[0];
  api.removeListener("request", normal);
  api.on("request", () => {});
  const started = Date.now();
  try {
    await assert.rejects(runCustomGame("anything", 300));
    assert.ok(Date.now() - started < 3000);
  } finally {
    api.removeAllListeners("request");
    api.on("request", normal);
  }
});
