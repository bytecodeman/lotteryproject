// Run "node createAdmin.js" and put the lines it prints in .env
const crypto = require("crypto");
const readline = require("readline");
const { hashPassword } = require("./auth");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

rl.question("Username: ", (username) => {
  rl.question("Password (not shown): ", async (password) => {
    rl.close();
    if (!username.trim() || password.length < 6) {
      console.error("\nA username and a password of 6+ characters are required");
      process.exitCode = 1;
      return;
    }
    console.log("\n\nPut these lines in .env:\n");
    console.log(`ADMIN_USERNAME="${username.trim()}"`);
    console.log(`ADMIN_PASSWORD_HASH=${await hashPassword(password)}`);
    console.log(`SESSION_SECRET=${crypto.randomBytes(32).toString("hex")}`);
  });
  // Stop readline echoing what is typed from here on
  rl._writeToOutput = () => {};
});
