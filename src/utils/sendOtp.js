const nodemailer = require("nodemailer");
const fs = require("fs");
const path = require("path");

function isValidEmail(email) {
  if (!email || typeof email !== "string") return false;
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
}

async function sendEmail(to, code) {
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;

  const APP_NAME = process.env.APP_NAME || "Kotah";
  const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || process.env.SMTP_FROM || "support@kotah.example";
  const APP_URL = process.env.APP_URL || "https://kotah.example";
  const YEAR = new Date().getFullYear();

  const subject = `${APP_NAME} — Your verification code`;
  const text = `Your verification code is: ${code}`;

  // Try to load HTML template from file; fall back to a simple HTML string if not available
  let html = `<p>Your verification code is: <strong>${code}</strong></p>`;
  try {
    const tplPath = path.join(__dirname, "kotah-otp-template.html");
    if (fs.existsSync(tplPath)) {
      const tpl = fs.readFileSync(tplPath, "utf8");
      html = tpl
        .replace(/{{APP_NAME}}/g, APP_NAME)
        .replace(/{{CODE}}/g, code)
        .replace(/{{YEAR}}/g, String(YEAR))
        .replace(/{{SUPPORT_EMAIL}}/g, SUPPORT_EMAIL)
        .replace(/{{APP_URL}}/g, APP_URL);
    }
  } catch (err) {
    console.warn("[sendOtp] Failed to load HTML template, using simple fallback", err.message || err);
  }

  if (!smtpUser || !smtpPass) {
    console.log("[sendOtp] SMTP not configured — falling back to log");
    console.log(`Sending OTP ${code} to ${to}`);
    return { ok: true, fallback: true };
  }

  // Normalize boolean/string envs and sensible defaults for SMTP
  const smtpSecure = typeof process.env.SMTP_SECURE !== "undefined"
    ? String(process.env.SMTP_SECURE).toLowerCase() === "true"
    : false;
  const smtpPort = Number(process.env.SMTP_PORT || (smtpSecure ? 465 : 587));
  const connectionTimeoutMs = Number(process.env.SMTP_CONNECTION_TIMEOUT_MS || 10000);
  const greetingTimeoutMs = Number(process.env.SMTP_GREETING_TIMEOUT_MS || 10000);
  const socketTimeoutMs = Number(process.env.SMTP_SOCKET_TIMEOUT_MS || 10000);

  // Create helper to build a transporter per-attempt.
  const buildTransporter = () => {
    const host = process.env.SMTP_HOST || "smtp.gmail.com";
    if (process.env.SMTP_DEBUG === "true") {
      console.log(`[sendOtp] SMTP config host=${host} port=${smtpPort} secure=${smtpSecure}`);
    }
    return nodemailer.createTransport({
      host,
      port: smtpPort,
      secure: smtpSecure,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
      connectionTimeout: connectionTimeoutMs,
      greetingTimeout: greetingTimeoutMs,
      socketTimeout: socketTimeoutMs,
    });
  };

  const mailOptions = {
    from: process.env.SMTP_FROM || smtpUser,
    to,
    subject,
    text,
    html,
  };

  // Wrap sendMail in a promise that enforces an overall timeout
  const sendMailWithTimeout = (transporter, mailOpts, timeoutMs = 5000) => {
    return new Promise((resolve, reject) => {
      let finished = false;
      const timer = setTimeout(() => {
        if (finished) return;
        finished = true;
        const err = new Error(`sendMail timed out after ${timeoutMs}ms`);
        err.code = "SENDMAIL_TIMEOUT";
        try {
          if (transporter && typeof transporter.close === "function") transporter.close();
        } catch (e) {}
        reject(err);
      }, timeoutMs);

      try {
        transporter.sendMail(mailOpts, (err, info) => {
          if (finished) return;
          finished = true;
          clearTimeout(timer);
          if (err) return reject(err);
          resolve(info);
        });
      } catch (err) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  };

  // Retry logic with exponential backoff for transient network errors/timeouts.
  const smtpRetries = Number(process.env.SMTP_RETRIES || 2);
  const baseDelay = Number(process.env.SMTP_RETRY_DELAY_MS || 2000);
  const sendTimeout = Number(process.env.SMTP_SEND_TIMEOUT_MS || 15000);

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const totalAttempts = Math.max(1, 1 + smtpRetries);
  let lastErr = null;

  for (let attempt = 1; attempt <= totalAttempts; attempt++) {
    const transporter = buildTransporter();
    try {
      if (attempt > 1) console.log(`[sendOtp] retry attempt ${attempt}/${totalAttempts}`);
      const info = await sendMailWithTimeout(transporter, mailOptions, sendTimeout);
      // success
      try {
        if (typeof transporter.close === "function") transporter.close();
      } catch (e) {}
      return { ok: true, info, attempt };
    } catch (err) {
      lastErr = err;
      console.error(`[sendOtp] attempt ${attempt} failed:`, err && err.message ? err.message : err, "code=", err && err.code ? err.code : "N/A");
      try {
        if (transporter && typeof transporter.close === "function") transporter.close();
      } catch (e) {}

      // If not last attempt, wait with exponential backoff
      if (attempt < totalAttempts) {
        const delay = baseDelay * Math.pow(2, attempt - 1);
        console.log(`[sendOtp] waiting ${delay}ms before next attempt`);
        // eslint-disable-next-line no-await-in-loop
        await sleep(delay);
        continue;
      }
    }
  }

  // All attempts failed
  console.error('[sendOtp] all send attempts failed', lastErr && lastErr.message ? lastErr.message : lastErr);
  return { ok: false, error: lastErr };
}

module.exports = async function sendOtp(destination, code) {
  try {
    const emailCandidate =
      typeof destination === "string"
        ? destination
        : destination &&
          (destination.email || destination.number || destination.phone);
    const email =
      typeof destination === "object" && destination && destination.email
        ? destination.email
        : typeof destination === "string"
        ? destination
        : null;

    if (email && isValidEmail(email)) {
      try {
        return await sendEmail(email, code);
      } catch (err) {
        console.error("[sendOtp] sendEmail failed", err);
        return { ok: false, error: err };
      }
    }

    if (destination && (destination.number || destination.phone)) {
      console.log(
        "[sendOtp] No valid email available. Using phone fallback (log only)."
      );
      console.log("Phone destination:", destination);
      console.log(`OTP ${code}`);
      return { ok: true, fallback: true };
    }

    console.warn("[sendOtp] No valid destination provided");
    return { ok: false, error: "No destination" };
  } catch (err) {
    console.error("Failed to send OTP", err);
    return { ok: false, error: err };
  }
};
