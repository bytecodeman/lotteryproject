const crypto = require("crypto");
const express = require("express");
const session = require("cookie-session");
const compression = require("compression");
const helmet = require("helmet");
const path = require("path");
const fetch = require("node-fetch");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const randomLibrary = require("./randomLibrary");
const mongo = require("./mongo");
const { checkCredentials, isLoggedIn } = require("./auth");
const { toRow } = require("./logView");
const { convertToHTML, convertToText } = require("./quickPicksToEmail");
const mailer = require("./mailer");
const { notifyPicksGenerated } = require("./notify");
const { runCustomGame } = require("./customGame");
const {
  validateEmail,
  validateQuickPicks,
  createLimiter,
} = require("./sendGuard");
//const cors = require("cors");

const app = express();
// One proxy in front of us: req.ip is the address that proxy saw, not one the
// caller can put in X-Forwarded-For.
app.set("trust proxy", 1);
//app.use(cors());
const port = process.env.PORT || 5000;
// Only the web server on this machine can connect. Anyone reaching the app
// directly could fake X-Forwarded-For and get around the rate limits.
const listener = app.listen(port, "127.0.0.1", () =>
  console.log("Express Server listening on Port " + listener.address().port)
);

app.set("json replacer", function (key, value) {
  // undefined values are set to `null`
  if (typeof value === "undefined") {
    return null;
  }
  return value;
});

app.use(compression());

app.use(
  helmet.contentSecurityPolicy({
    useDefaults: true,
    directives: {
      defaultSrc: ["*", "data:", "'unsafe-inline'", "'unsafe-eval'"],
      scriptSrc: ["*", "data:", "blob:", "'unsafe-inline'", "'unsafe-eval'"],
      connectSrc: ["*", "data:", "blob:", "'unsafe-inline'"],
      styleSrc: ["*", "data:", "blob:", "'unsafe-inline'"],
      imgSrc: ["*", "data:", "blob:", "'unsafe-inline'"],
      frameSrc: ["*", "data:", "blob:", "'unsafe-inline'"],
      // Obsolete, and browsers warn about it. Helmet adds it by default.
      blockAllMixedContent: null,
    },
    reportOnly: false,
  })
);

app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    name: "lotteryquickpickssilvestri",
    // Without SESSION_SECRET, logins end whenever the server restarts
    keys: [process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex")],
    sameSite: "lax",
  })
);
// CORS Headers => Required for cross-origin/ cross-server communication
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept, Authorization"
  );
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PATCH, DELETE, OPTIONS"
  );
  next();
});

const getClientIPAddr = (req) => {
  return (
    req.headers["x-forwarded-for"] ||
    req.connection.remoteAddress ||
    req.socket.remoteAddress ||
    req.connection.socket.remoteAddress
  ).split(",")[0];
};

const HOUR = 60 * 60 * 1000;

app.set("view engine", "pug");
app.set("views", path.join(__dirname, "views"));

//*************************************************************

function storeInDatabase(operation, data, req) {
  // Not awaited: the response doesn't wait for the database
  mongo.logData({
    operation,
    ...data,
    // Error messages can repeat whatever the caller sent
    message: String(data.message).slice(0, 200),
    ip: req.ip,
    timestamp: new Date(),
  });
}

function gamesSupported() {
  return { gamesSupported: randomLibrary.gamesSupported };
}

//*************************************************************

app.use(express.static(path.join(__dirname, "build")));

// The email page exists only in the browser, so a refresh returns to the main
// page. A regex because "/send/" would redirect to itself.
app.get(/^\/send$/, (req, res) => res.redirect("./"));

app.get("/api/supportedgames", (req, res) => {
  const method = "GET";
  let message;
  let gs;
  let status;
  try {
    message = "OK";
    gs = gamesSupported();
    status = 200;
  } catch (error) {
    message = "ERROR: " + (error.message || "Something went wrong!");
    gs = null;
    status = 422;
  }
  const data = {
    message,
    method,
    gs,
  };
  res.status(200).json(data);
});

app.post("/api/supportedgames", (req, res) => {
  const method = "POST";
  let message;
  let gs;
  let status;
  try {
    message = "OK";
    gs = gamesSupported();
    status = 200;
  } catch (error) {
    message = "ERROR: " + (error.message || "Something went wrong!");
    gs = null;
    status = 422;
  }
  const data = {
    message,
    method,
    gs,
  };
  res.status(200).json(data);
});

//*************************************************************

function getTheQuickPicks(reqData) {
  let gameIndex;
  const game = String(reqData.game ?? "").trim().toLowerCase();
  if (
    game === "" ||
    (gameIndex = randomLibrary.gamesSupported
      .map((e) => e.shortname)
      .indexOf(game)) < 0
  ) {
    throw new Error(`Bad Game Specified: ${reqData.game ?? "none"}`);
  }

  const testNumber = /^\d+$/.test(reqData.number);
  if (!testNumber) {
    throw new Error(`Invalid Number of Games: ${reqData.number}`);
  }
  const number = reqData.number > 25 ? 25 : reqData.number;

  const { type, minnumber, maxnumber, count, pball } =
    randomLibrary.gamesSupported[gameIndex];

  // Optional: a missing value means no numbers were requested
  const requestedNumbers = String(reqData.mustIncludeNumbers ?? "")
    .split(/[\s,]+/)
    .filter((e) => e !== "")
    .map((e) => Number(e));
  const mustIncludeNumbers = [...new Set(requestedNumbers)];
  if (
    type === randomLibrary.gamesSupported.RANDOM &&
    mustIncludeNumbers.length > 0
  ) {
    throw new Error("Numbers to include are not allowed for this game");
  }
  if (
    !mustIncludeNumbers.every(
      (e) => Number.isInteger(e) && e >= minnumber && e <= maxnumber
    )
  ) {
    throw new Error(
      `Numbers to include must be whole numbers from ${minnumber} to ${maxnumber}`
    );
  }
  if (mustIncludeNumbers.length > count) {
    throw new Error("Too many numbers to include");
  }

  // Optional: 0 means pick the extra ball at random
  const desiredPowerBall = Number(reqData.desiredPowerBall ?? 0);
  if (desiredPowerBall !== 0) {
    if (!pball) {
      throw new Error("No desired extra ball allowed for this game");
    }
    if (
      !Number.isInteger(desiredPowerBall) ||
      desiredPowerBall < pball.minnumber ||
      desiredPowerBall > pball.maxnumber
    ) {
      throw new Error(
        `Desired extra ball must be a whole number from ${pball.minnumber} to ${pball.maxnumber}`
      );
    }
  }

  const qp = randomLibrary.generateQuickPicks(
    gameIndex,
    number,
    mustIncludeNumbers,
    desiredPowerBall
  );
  const padding = randomLibrary.gamesSupported[gameIndex].padding;
  const longName = randomLibrary.gamesSupported[gameIndex].longname;
  return { longName, padding, qp };
}

// High enough for a whole class sharing one IP address
const allowPicksFromIP = createLimiter({ max: 300, windowMs: HOUR });

// Refused requests aren't logged, so they can't fill the database
function limitPicks(req, res, next) {
  if (allowPicksFromIP(req.ip)) {
    next();
  } else {
    res
      .status(429)
      .json({ qp: null, message: "Too many requests. Try again later." });
  }
}

app.get("/api/:game/:number", limitPicks, (req, res) => {
  const reqData = req.params;
  const method = "GET";
  let message;
  let qp;
  let status;
  try {
    message = "OK";
    qp = getTheQuickPicks(reqData);
    status = 200;
  } catch (error) {
    message = "ERROR: " + (error.message || "Something went wrong!");
    qp = null;
    status = 422;
  }
  const data = {
    message,
    method,
    qp,
  };
  storeInDatabase("Gen QP", data, req);
  // Not awaited: the response doesn't wait for the mail server
  if (qp) notifyPicksGenerated(qp, req.ip);
  res.status(status).json(data);
});

app.post("/api/getquickpicks", limitPicks, async (req, res) => {
  const reqData = req.body;
  let message;
  let qp;
  let status;
  try {
    qp = getTheQuickPicks(reqData);
    message = "OK";
    status = 200;
  } catch (error) {
    qp = null;
    message = error.message;
    status = 422;
  }
  const data = {
    qp,
    message,
  };
  storeInDatabase("Gen QP", data, req);
  // Not awaited: the response doesn't wait for the mail server
  if (qp) notifyPicksGenerated(qp, req.ip);
  res.status(status).json(data);
});

//*************************************************************

const MAX_DESCRIPTION = 500;

// Every request that gets past these costs money. The daily limit starts over
// when the server restarts, so also set a spending limit in the Claude Console.
const allowCustomFromIP = createLimiter({ max: 60, windowMs: HOUR });
const allowCustomOverall = createLimiter({ max: 80, windowMs: 24 * HOUR });

app.post("/api/custompicks", async (req, res) => {
  if (!allowCustomFromIP(req.ip)) {
    // Not logged, so a blocked visitor can't keep adding entries
    res.status(429).json({ message: "Too many requests. Try again later." });
    return;
  }

  const description =
    typeof req.body.description === "string" ? req.body.description.trim() : "";
  const reply = (status, message, data = {}) => {
    const { tokens, ...answer } = data;
    storeInDatabase(
      "Custom QP",
      {
        description: description.slice(0, MAX_DESCRIPTION),
        ...data,
        status,
        message,
      },
      req
    );
    res.status(status).json({ message, ...answer });
  };

  if (!description || description.length > MAX_DESCRIPTION) {
    reply(422, `Describe your game in up to ${MAX_DESCRIPTION} characters`);
    return;
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    reply(503, "The custom generator is not available");
    return;
  }
  const captcha = await validRecaptcha(req.body.token, req.ip, "custompicks");
  if (!captcha.success) {
    reply(403, "Captcha not validated");
    return;
  }
  if (!allowCustomOverall("all")) {
    reply(429, "The custom generator has reached its limit for today");
    return;
  }

  try {
    const result = await runCustomGame(description);
    reply(200, result.qp ? "OK" : "Asked for details", result);
    if (result.qp) notifyPicksGenerated(result.qp, req.ip);
  } catch (error) {
    console.error("Custom game error:", error.message);
    reply(503, "The custom generator is not available right now");
  }
});

//*************************************************************

const validRecaptcha = async (token, ip, action) => {
  const siteVerify = "https://www.google.com/recaptcha/api/siteverify";
  if (typeof token !== "string" || token === "") {
    return { success: false, captchaError: "Missing token" };
  }
  // URLSearchParams escapes the token so it can't add or replace parameters
  const postBody = new URLSearchParams({
    secret: `${process.env.RECAPTCHA_SECRET_KEY}`,
    response: token,
    remoteip: ip,
  });
  try {
    const response = await fetch(siteVerify, {
      method: "POST",
      body: postBody,
    });

    if (!response.ok) {
      throw new Error(response.statusText);
    }

    const responseData = await response.json();

    return {
      success:
        responseData.success &&
        responseData.action === action &&
        responseData.score >= 0.7,
    };
  } catch (error) {
    return { success: false, captchaError: error.message };
  }
};

app.post("/api/verifytoken", async (req, res) => {
  const reqData = req.body;
  const token = reqData.token;
  let status;
  const ip = getClientIPAddr(req);
  try {
    const response = await validRecaptcha(token, ip, "getquickpicks");
    status = response.success;
  } catch (error) {
    status = false;
  }
  res.json({ success: status });
});

//*************************************************************

const allowLoginFromIP = createLimiter({ max: 10, windowMs: HOUR / 4 });

// Redirects here are relative because the live site runs under a subfolder

function checkSignIn(req, res, next) {
  res.set("Cache-Control", "no-store");
  if (isLoggedIn(req.session)) {
    next();
  } else {
    res.redirect("login");
  }
}

// Newest entries first: 100 unless ?limit= asks for another number, up to 1000.
// ?format=json returns the raw entries instead of a page.
app.get("/api/log", checkSignIn, async (req, res) => {
  const requested = Number.parseInt(req.query.limit, 10);
  const limit = requested > 0 ? Math.min(requested, 1000) : 100;
  const asJSON = req.query.format === "json";
  try {
    const entries = await mongo.getLog(limit);
    if (asJSON) {
      res.json(entries);
    } else {
      res.render("log", { rows: entries.map(toRow), limit });
    }
  } catch (error) {
    console.error("Could not read log:", error.message);
    const message = "The log is not available";
    res.status(503);
    if (asJSON) {
      res.json({ message });
    } else {
      res.render("log", { error: message, limit });
    }
  }
});

app.get("/api/login", (req, res) => {
  res.render("login");
});

app.get("/api/logout", (req, res) => {
  req.session = null; // cookie-session clears the cookie
  res.redirect("login");
});

app.post("/api/login", async (req, res) => {
  const fail = (status, message) =>
    res.status(status).render("login", { error: message });

  if (!allowLoginFromIP(req.ip)) {
    fail(429, "Too many login attempts. Try again later.");
    return;
  }
  const { id, password } = req.body;
  if (typeof id !== "string" || typeof password !== "string" || !id || !password) {
    fail(400, "Please enter both id and password");
    return;
  }
  try {
    if (!(await checkCredentials(id, password))) {
      fail(401, "Invalid credentials!");
      return;
    }
    req.session.loggedInAt = Date.now();
    res.redirect("log");
  } catch (error) {
    console.error("Login error:", error.message);
    fail(500, "Something went wrong!");
  }
});

//*************************************************************

const allowSendFromIP = createLimiter({ max: 10, windowMs: HOUR });
const allowSendOverall = createLimiter({ max: 100, windowMs: HOUR });

app.post("/api/send", async function (req, res) {
  let data;
  // Failures are logged too, not just the emails that were sent
  const reply = (status, message) => {
    storeInDatabase("Send Email", { ...data, status, message }, req);
    res.status(status).json({ message });
  };

  if (!allowSendFromIP(req.ip)) {
    // Not logged, so a blocked sender can't keep adding entries
    res.status(429).json({ message: "Too many emails. Try again later." });
    return;
  }

  try {
    data = {
      email: validateEmail(req.body.email),
      quickPicks: validateQuickPicks(req.body.quickPicks),
    };
  } catch (error) {
    reply(422, error.message);
    return;
  }

  const captcha = await validRecaptcha(req.body.token, req.ip, "sendemail");
  if (!captcha.success) {
    reply(403, "Captcha not validated");
    return;
  }

  if (!allowSendOverall("all")) {
    reply(429, "Too many emails. Try again later.");
    return;
  }

  try {
    await mailer.sendEmail({
      from: process.env.EMAIL,
      to: data.email, // one validated address
      bcc: process.env.NOTIFICATION_EMAIL,
      subject: `Here are your Lucky ${data.quickPicks.longName} Quick Picks`,
      text: convertToText(data.quickPicks), // plain text body
      html: convertToHTML(data.quickPicks), // html body
    });

    reply(200, "Message Sent");
  } catch (error) {
    console.error("Error sending email:", error);
    reply(422, "ERROR sending message");
  }
});
