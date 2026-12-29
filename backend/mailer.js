const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  // The mail server is on this machine, so the connection never leaves it and
  // doesn't need TLS (or a valid certificate).
  host: "localhost",
  port: 25,
  ignoreTLS: true,
});

const sendEmail = async (emailOptions) => {
  return transporter.sendMail(emailOptions);
};

module.exports = {
  sendEmail,
};
