const crypto = require("crypto");
const { promisify } = require("util");

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;
const SESSION_HOURS = 8;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const key = await scrypt(password, salt, KEY_LENGTH);
  return `${salt}:${key.toString("hex")}`;
}

// False for everyone until ADMIN_USERNAME and ADMIN_PASSWORD_HASH are set.
async function checkCredentials(id, password) {
  const { ADMIN_USERNAME, ADMIN_PASSWORD_HASH } = process.env;
  const [salt, hash] = (ADMIN_PASSWORD_HASH || "").split(":");
  const expected = Buffer.from(hash || "", "hex");
  if (!ADMIN_USERNAME || !salt || expected.length !== KEY_LENGTH) {
    console.warn("Admin login is not set up: run node createAdmin.js");
    return false;
  }
  const actual = await scrypt(password, salt, KEY_LENGTH);
  return crypto.timingSafeEqual(actual, expected) && id === ADMIN_USERNAME;
}

// The session lives in the cookie, so the server enforces its age here.
function isLoggedIn(session) {
  const age = Date.now() - session?.loggedInAt;
  return age >= 0 && age < SESSION_HOURS * 60 * 60 * 1000;
}

module.exports = { hashPassword, checkCredentials, isLoggedIn };
