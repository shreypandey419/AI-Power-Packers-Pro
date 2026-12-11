import assert from "node:assert/strict";
import test from "node:test";
import crypto from "node:crypto";
import Booking from "../models/Booking.js";
import { verifyPayment } from "../controllers/bookingController.js";

test("payment verification only looks up a booking owned by the authenticated customer", async (t) => {
  const previousSecret = process.env.RAZORPAY_KEY_SECRET;
  const secret = "synthetic-payment-signing-secret";
  process.env.RAZORPAY_KEY_SECRET = secret;
  const previousFindOne = Booking.findOne;
  let lookup;
  Booking.findOne = async (query) => {
    lookup = query;
    return null;
  };
  t.after(() => {
    Booking.findOne = previousFindOne;
    if (previousSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = previousSecret;
  });

  const orderId = "synthetic-order-id";
  const paymentId = "synthetic-payment-id";
  const signature = crypto.createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const res = {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  await verifyPayment({
    user: { id: "synthetic-customer-id" },
    body: {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    },
  }, res);

  assert.deepEqual(lookup, {
    razorpayOrderId: orderId,
    user: "synthetic-customer-id",
  });
  assert.equal(res.statusCode, 404);
});
