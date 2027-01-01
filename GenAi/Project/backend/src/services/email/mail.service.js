import nodemailer from "nodemailer";
import { env } from "../../config/env.js";

/**
 * Sends email through Gmail with an app password (GMAIL_USER, GMAIL_APP_PASSWORD).
 * Without them, as when running locally, the email is printed to the console instead.
 */

/** @type {import("nodemailer").Transporter | null} */
let transporter = null;

function getTransporter() {
  transporter ??= nodemailer.createTransport({
    service: "gmail",
    auth: { user: env.GMAIL_USER, pass: env.GMAIL_APP_PASSWORD },
    // Sign-up waits for the email, so a stuck connection must give up.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transporter;
}

/** In an object so tests can replace `send`. */
export const mailer = {
  /**
   * @param {{ to: string, subject: string, text: string, html: string }} message
   * @returns {Promise<void>}
   * @throws {Error} When Gmail refuses or can't be reached.
   */
  async send({ to, subject, text, html }) {
    if (!env.GMAIL_USER || !env.GMAIL_APP_PASSWORD) {
      if (env.NODE_ENV !== "test") console.log(`[mail] Gmail isn't set up, so not sent. To ${to}: ${subject}\n${text}`);
      return;
    }
    await getTransporter().sendMail({ from: { name: "talkin", address: env.GMAIL_USER }, to, subject, text, html });
  },
};
