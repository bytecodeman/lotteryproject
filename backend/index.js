const express = require("express");
const session = require("cookie-session");
const compression = require("compression");
const helmet = require("helmet");
const path = require("path");
const fetch = require("node-fetch");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const randomLibrary = require("./randomLibrary");
//const mongo = require("./mongo");
const { convertToHTML, convertToText } = require("./quickPicksToEmail");
//const mailer = require("./oauth2mailer");
const mailer = require("./mailer");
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
const listener = app.listen(port, "0.0.0.0", () =>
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
      defaultSrc: [
        "*",
        "data:",
        "'unsafe-inline'",
        "'unsafe-eval'",
        "'unsafe-dynamic'",
      ],
      scriptSrc: ["*", "data:", "blob:", "'unsafe-inline'", "'unsafe-eval'"],
      connectSrc: ["*", "data:", "blob:", "'unsafe-inline'"],
      styleSrc: ["*", "data:", "blob:", "'unsafe-inline'"],
      imgSrc: ["*", "data:", "blob:", "'unsafe-inline'"],
      frameSrc: ["*", "data:", "blob:", "'unsafe-inline'"],
    },
    reportOnly: false,
  })
);

app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    name: "lotteryquickpickssilvestri",
    keys: ["xyzzy"],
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

app.set("view engine", "pug");

//*************************************************************

function storeInDatabase(operation, data, req) {
  const ip = getClientIPAddr(req);
  const logData = {
    operation,
    ...data,
    ip,
    timestamp: Date.now(),
  };
  //mongo.logData(logData);
}

function gamesSupported() {
  return { gamesSupported: randomLibrary.gamesSupported };
}

//*************************************************************

app.use(express.static(path.join(__dirname, "build")));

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
  const game = reqData.game.trim().toLowerCase();
  if (
    game === "" ||
    (gameIndex = randomLibrary.gamesSupported
      .map((e) => e.shortname)
      .indexOf(game)) < 0
  ) {
    throw new Error(`Bad Game Specified: ${reqData.game}`);
  }

  const testNumber = /^\d+$/.test(reqData.number);
  if (!testNumber) {
    throw new Error(`Invalid Number of Games: ${reqData.number}`);
  }
  const number = reqData.number > 25 ? 25 : reqData.number;

  const { minnumber, maxnumber, count, pball } =
    randomLibrary.gamesSupported[gameIndex];

  // Optional: a missing value means no numbers were requested
  const requestedNumbers = String(reqData.mustIncludeNumbers ?? "")
    .split(/[\s,]+/)
    .filter((e) => e !== "")
    .map((e) => Number(e));
  const mustIncludeNumbers = [...new Set(requestedNumbers)];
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

  // Optional: 0 means pick the Power Ball at random
  const desiredPowerBall = Number(reqData.desiredPowerBall ?? 0);
  if (desiredPowerBall !== 0) {
    if (!pball) {
      throw new Error("No desired Power Ball allowed for this game");
    }
    if (
      !Number.isInteger(desiredPowerBall) ||
      desiredPowerBall < pball.minnumber ||
      desiredPowerBall > pball.maxnumber
    ) {
      throw new Error(
        `Desired Power Ball must be a whole number from ${pball.minnumber} to ${pball.maxnumber}`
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

app.get("/api/:game/:number", (req, res) => {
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
  res.status(status).json(data);
});

app.post("/api/getquickpicks", async (req, res) => {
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
  res.status(status).json(data);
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

app.get("/api/log", checkSignIn, (request, response) => {
  database.find({}, (err, data) => {
    if (err) {
      response.end();
      return;
    }
    response.json(data);
  });
});

function checkSignIn(req, res, next) {
  if (req.session.userLoggedIn) {
    next(); //If session exists, proceed to page
  } else {
    res.redirect("/login");
  }
}

app.get("/api/login", function (req, res) {
  res.render("login", { message: "Please login" });
});

app.get("/api/logout", function (req, res) {
  req.session.destroy(function () {
    console.log("user logged out.");
  });
  res.redirect("/login");
});

app.post("/api/login", function (req, res) {
  if (!req.body.id || !req.body.password) {
    res.render("login", { message: "Please enter both id and password" });
  } else if (req.body.id === "Tony" && req.body.password === "Silvestri") {
    req.session.userLoggedIn = true;
    res.redirect("/log");
  } else {
    res.render("login", { message: "Invalid credentials!" });
  }
});

//*************************************************************

const HOUR = 60 * 60 * 1000;
const allowSendFromIP = createLimiter({ max: 10, windowMs: HOUR });
const allowSendOverall = createLimiter({ max: 100, windowMs: HOUR });

app.post("/api/send", async function (req, res) {
  if (!allowSendFromIP(req.ip)) {
    res.status(429).json({ message: "Too many emails. Try again later." });
    return;
  }

  let data;
  try {
    data = {
      email: validateEmail(req.body.email),
      quickPicks: validateQuickPicks(req.body.quickPicks),
    };
  } catch (error) {
    res.status(422).json({ message: error.message });
    return;
  }

  const captcha = await validRecaptcha(req.body.token, req.ip, "sendemail");
  if (!captcha.success) {
    res.status(403).json({ message: "Captcha not validated" });
    return;
  }

  if (!allowSendOverall("all")) {
    res.status(429).json({ message: "Too many emails. Try again later." });
    return;
  }

  let statusCode;
  let statusInfo;
  try {
    await mailer.sendEmail({
      from: process.env.EMAIL,
      to: data.email, // one validated address
      bcc: "tonysilvestri@bytecodeman.com",
      subject: `Here are your Lucky ${data.quickPicks.longName} Quick Picks`,
      text: convertToText(data.quickPicks), // plain text body
      html: convertToHTML(data.quickPicks), // html body
    });

    storeInDatabase("Send Email", data, req);

    statusCode = 200;
    statusInfo = {
      message: "Message Sent",
    };
  } catch (error) {
    console.error("Error sending email:", error);
    statusCode = 422;
    statusInfo = {
      message: "ERROR sending message",
    };
  }

  res.status(statusCode).json(statusInfo);
});
