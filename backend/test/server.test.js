// Runs the real server on a free port, with a temporary login and no database.
// Never send a captcha token here: that would contact Google.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("path");
const { hashPassword } = require("../auth");

const LOGIN = { id: "tester", password: "test-password" };
let server;
let base;

before(async () => {
  server = spawn(process.execPath, [path.join(__dirname, "../index.js")], {
    env: {
      ...process.env,
      // These win over .env, so the tests can't reach the real log or accounts
      PORT: "0",
      NODE_ENV: "production",
      MONGODB_URI: "",
      NOTIFICATION_EMAIL: "",
      ANTHROPIC_API_KEY: "test-key-never-used",
      RECAPTCHA_SECRET_KEY: "",
      SESSION_SECRET: "only-for-tests",
      ADMIN_USERNAME: LOGIN.id,
      ADMIN_PASSWORD_HASH: await hashPassword(LOGIN.password),
    },
  });
  let output = "";
  await new Promise((resolve, reject) => {
    const read = (chunk) => {
      output += chunk;
      const port = output.match(/listening on Port (\d+)/)?.[1];
      // Wait for both, to be sure the database really is off
      if (port && output.includes("usage will not be logged")) {
        base = `http://127.0.0.1:${port}`;
        resolve();
      }
    };
    server.stdout.on("data", read);
    server.stderr.on("data", read);
    server.on("exit", () => reject(new Error("Server stopped:\n" + output)));
    setTimeout(
      () => reject(new Error("Server not ready:\n" + output)),
      15000
    ).unref();
  });
});

after(() => server?.kill());

// The limits count by address, so each test uses its own
const call = (url, { ip = "192.0.2.1", headers, ...options } = {}) =>
  fetch(base + url, {
    redirect: "manual",
    headers: { "X-Forwarded-For": ip, ...headers },
    ...options,
  });

const postJSON = async (url, body, ip) => {
  const response = await call(url, {
    ip,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

test("limits page-load captcha checks by address", async () => {
  const check = () => postJSON("/api/verifytoken", {}, "192.0.2.77");
  assert.deepEqual(await check(), { status: 200, body: { success: false } });
  await Promise.all(Array.from({ length: 299 }, check));
  assert.equal((await check()).status, 429);
});

const logIn = (login, options) =>
  call("/api/login", {
    method: "POST",
    body: new URLSearchParams(login),
    ...options,
  });

const cookieFrom = (response) =>
  response.headers
    .getSetCookie()
    .map((e) => e.split(";")[0])
    .join("; ");

test("lists the games with their categories", async () => {
  const { gs } = await (await call("/api/supportedgames")).json();
  assert.ok(gs.gamesSupported.length > 0);
  assert.ok(gs.gamesSupported.every((e) => e.shortname && e.category));
});

test("generates picks by POST and GET", async () => {
  const { status, body } = await postJSON("/api/getquickpicks", {
    game: "powerball",
    number: "3",
    mustIncludeNumbers: "7, 7 8",
    desiredPowerBall: "9",
  });
  assert.equal(status, 200);
  assert.equal(body.qp.longName, "Powerball");
  assert.equal(body.qp.qp.length, 3);
  for (const { numbers, pball } of body.qp.qp) {
    assert.ok(numbers.includes(7) && numbers.includes(8));
    assert.equal(pball, 9);
  }

  const response = await call("/api/megabucks/99");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).qp.qp.length, 25);
});

test("refuses bad requests with a clear message", async () => {
  const cases = [
    [{}, /Bad Game Specified: none/],
    [{ game: "nosuch", number: 1 }, /Bad Game Specified: nosuch/],
    [{ game: "powerball", number: "x" }, /Invalid Number of Games/],
    [{ game: "powerball", number: 1, mustIncludeNumbers: "70" }, /from 1 to 69/],
    [{ game: "powerball", number: 1, mustIncludeNumbers: "1 2 3 4 5 6" }, /Too many/],
    [{ game: "powerball", number: 1, desiredPowerBall: 27 }, /from 1 to 26/],
    [{ game: "megabucks", number: 1, desiredPowerBall: 1 }, /No desired extra ball/],
    [{ game: "flpick3", number: 1, mustIncludeNumbers: "3" }, /not allowed/],
  ];
  for (const [request, message] of cases) {
    const { status, body } = await postJSON("/api/getquickpicks", request);
    assert.equal(status, 422, JSON.stringify(request));
    assert.match(body.message, message);
  }
});

test("won't send email without a valid address, picks and captcha", async () => {
  const quickPicks = {
    longName: "Cash Pop (FL)",
    qp: [{ numbers: [3] }],
  };
  const ip = "192.0.2.2";
  const send = async (body) => (await postJSON("/api/send", body, ip)).status;
  assert.equal(await send({ email: "nobody", quickPicks }), 422);
  assert.equal(await send({ email: "a@example.com" }), 422);
  assert.equal(await send({ email: "a@example.com", quickPicks }), 403);
});

test("custom games need a description and a captcha", async () => {
  const custom = async (body) =>
    (await postJSON("/api/custompicks", body)).status;
  assert.equal(await custom({}), 422);
  assert.equal(await custom({ description: "x".repeat(501) }), 422);
  // Refused before anything is sent to Claude
  assert.equal(await custom({ description: "5 numbers" }), 403);
});

test("the log requires login", async () => {
  for (const url of ["/api/log", "/api/log?format=json"]) {
    const response = await call(url);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "login");
  }
});

test("logs in, opens the log and logs out", async () => {
  const ip = "192.0.2.3";
  const response = await logIn(LOGIN, { ip });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "log");
  const cookie = cookieFrom(response);

  // 503 is past the login check: there is no database here to read
  const openLog = async (c) =>
    (await call("/api/log", { headers: { cookie: c } })).status;
  assert.equal(await openLog(cookie), 503);
  assert.equal(await openLog(cookie.replace(/=./, "=A")), 302);

  const logout = await call("/api/logout", { headers: { cookie } });
  assert.match(logout.headers.getSetCookie().join(), /expires=Thu, 01 Jan 1970/);
});

test("refuses a wrong or missing password", async () => {
  const ip = "192.0.2.4";
  const wrong = await logIn({ ...LOGIN, password: "wrong" }, { ip });
  assert.equal(wrong.status, 401);
  assert.match(await wrong.text(), /alert-danger.*Invalid credentials/);
  assert.equal((await logIn({ id: LOGIN.id }, { ip })).status, 400);
});

test("blocks repeated login attempts, even with the right password", async () => {
  const ip = "192.0.2.5";
  for (let i = 0; i < 10; i++) await logIn({ id: "x" }, { ip });
  assert.equal((await logIn(LOGIN, { ip })).status, 429);
});

test("the login cookie is Secure over HTTPS", async () => {
  const response = await logIn(LOGIN, {
    headers: { "X-Forwarded-For": "192.0.2.6", "X-Forwarded-Proto": "https" },
  });
  const cookies = response.headers.getSetCookie();
  assert.ok(cookies.length > 0);
  for (const cookie of cookies) {
    assert.match(cookie, /; secure/i);
    assert.match(cookie, /; httponly/i);
  }
});
