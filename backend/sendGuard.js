const { gamesSupported } = require("./randomLibrary");

const MAX_PICKS = 25;
const CUSTOM_GAME = "Custom Game";

// One plain address only: no lists, display names, quotes or line breaks.
const EMAIL_PATTERN =
  /^[a-z0-9_%+'-]+(\.[a-z0-9_%+'-]+)*@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

function validateEmail(email) {
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    !EMAIL_PATTERN.test(email)
  ) {
    throw new Error("Please enter one valid email address");
  }
  return email;
}

const inRange = (n, { minnumber, maxnumber }) =>
  Number.isInteger(n) && n >= minnumber && n <= maxnumber;

// A custom game has no entry to check against, so its first pick sets the shape
// and every number must be within the generator's limits.
function customGameFor({ padding, qp }) {
  const limits = { minnumber: 0, maxnumber: 999 };
  const first = Array.isArray(qp) ? qp[0] : undefined;
  const count = Array.isArray(first?.numbers) ? first.numbers.length : 0;
  if (count < 1 || count > 20) return undefined;
  return {
    longname: CUSTOM_GAME,
    padding: padding === true,
    count,
    ...limits,
    pball: first.pball == null ? null : limits,
  };
}

// Rebuilds the quick picks from known games and in-range integers, so nothing
// else the caller sends can reach the email's subject or body.
function validateQuickPicks(quickPicks) {
  const { longName, qp } = quickPicks || {};
  const game =
    longName === CUSTOM_GAME
      ? customGameFor(quickPicks)
      : gamesSupported.find((e) => e.longname === longName);
  if (!game || !Array.isArray(qp) || qp.length < 1 || qp.length > MAX_PICKS) {
    throw new Error("Invalid quick picks");
  }

  const cleanPicks = qp.map((pick) => {
    const { numbers, pball } = pick || {};
    if (
      !Array.isArray(numbers) ||
      numbers.length !== game.count ||
      !numbers.every((n) => inRange(n, game)) ||
      (game.pball ? !inRange(pball, game.pball) : pball != null)
    ) {
      throw new Error("Invalid quick picks");
    }
    return game.pball ? { numbers, pball } : { numbers };
  });

  return { longName: game.longname, padding: game.padding, qp: cleanPicks };
}

// Fixed-window counter held in memory: it resets when the server restarts.
function createLimiter({ max, windowMs }) {
  const windows = new Map();
  return (key) => {
    const now = Date.now();
    for (const [k, w] of windows) {
      if (w.expires <= now) windows.delete(k);
    }
    const current = windows.get(key) || { count: 0, expires: now + windowMs };
    if (current.count >= max) return false;
    current.count++;
    windows.set(key, current);
    return true;
  };
}

module.exports = {
  CUSTOM_GAME,
  validateEmail,
  validateQuickPicks,
  createLimiter,
};
