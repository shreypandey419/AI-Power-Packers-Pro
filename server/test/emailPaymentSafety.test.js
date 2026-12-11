import assert from "node:assert/strict";
import test from "node:test";
import {
  createRazorpayClient,
} from "../config/razorpay.js";
import {
  createQuotationEmailSender,
  EmailDeliveryDisabledError,
  isAllowedLocalEmailSink,
} from "../utils/sendQuotationEmail.js";
import { emailQuotation } from "../controllers/quotationController.js";

const emailMessage = {
  to: "synthetic-recipient@example.test",
  subject: "Synthetic quotation",
  text: "Test-only email content",
  attachmentPath: "./synthetic-quotation.pdf",
};

test("local/demo email defaults to disabled even when Gmail-shaped config exists", async () => {
  let transportCreations = 0;
  const sendEmail = createQuotationEmailSender({
    env: {
      APP_ENV: "development",
      EMAIL_USER: "synthetic@example.test",
      EMAIL_PASS: "synthetic-placeholder",
    },
    createTransport() {
      transportCreations += 1;
      return { async sendMail() {} };
    },
  });

  await assert.rejects(sendEmail(emailMessage), EmailDeliveryDisabledError);
  assert.equal(transportCreations, 0);
});

test("an explicit loopback email sink can be exercised with a mocked transport", async () => {
  let transportUrl;
  let sentMessage;
  const sendEmail = createQuotationEmailSender({
    env: {
      APP_ENV: "development",
      EMAIL_DELIVERY_MODE: "sink",
      EMAIL_SINK_URL: "smtp://127.0.0.1:1025",
    },
    createTransport(url) {
      transportUrl = url;
      return { async sendMail(message) { sentMessage = message; } };
    },
  });

  await sendEmail(emailMessage);

  assert.equal(transportUrl, "smtp://127.0.0.1:1025");
  assert.equal(sentMessage.to, emailMessage.to);
  assert.equal(sentMessage.from, "packerspro-demo@localhost");
});

test("sink configuration rejects non-local hosts", async () => {
  assert.equal(isAllowedLocalEmailSink("smtp://mailpit:1025"), true);
  assert.equal(isAllowedLocalEmailSink("smtp://smtp.example.com:1025"), false);
  let transportCreations = 0;
  const sendEmail = createQuotationEmailSender({
    env: { APP_ENV: "staging", EMAIL_DELIVERY_MODE: "sink", EMAIL_SINK_URL: "smtp://smtp.example.com:1025" },
    createTransport() {
      transportCreations += 1;
      return { async sendMail() {} };
    },
  });

  await assert.rejects(sendEmail(emailMessage), EmailDeliveryDisabledError);
  assert.equal(transportCreations, 0);
});

test("quotation email endpoint gives a safe disabled response without logging the recipient", async (t) => {
  const previousEnvironment = process.env.APP_ENV;
  process.env.APP_ENV = "development";
  const consoleLog = console.log;
  let logCalls = 0;
  console.log = () => { logCalls += 1; };
  t.after(() => {
    console.log = consoleLog;
    if (previousEnvironment === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = previousEnvironment;
  });

  const res = {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await emailQuotation({ body: { email: emailMessage.to } }, res);

  assert.equal(res.statusCode, 503);
  assert.equal(res.body.message, "Email delivery is disabled in local/demo mode.");
  assert.equal(logCalls, 0);
});

test("Razorpay client construction is disabled locally even when test-shaped keys exist", () => {
  let constructorCalls = 0;
  class SpyRazorpay {
    constructor() { constructorCalls += 1; }
  }

  const client = createRazorpayClient({
    APP_ENV: "development",
    RAZORPAY_KEY_ID: "synthetic-test-key-id",
    RAZORPAY_KEY_SECRET: "synthetic-test-key-secret",
  }, SpyRazorpay);

  assert.equal(client, null);
  assert.equal(constructorCalls, 0);
});

test("Razorpay requires an explicitly configured non-local environment", () => {
  let constructorCalls = 0;
  class SpyRazorpay {
    constructor(options) { constructorCalls += 1; this.options = options; }
  }

  const client = createRazorpayClient({
    NODE_ENV: "production",
    RAZORPAY_KEY_ID: "synthetic-test-key-id",
    RAZORPAY_KEY_SECRET: "synthetic-test-key-secret",
  }, SpyRazorpay);
  assert.equal(client, null);
  assert.equal(constructorCalls, 0);
});
