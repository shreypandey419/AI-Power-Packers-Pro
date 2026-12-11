import assert from "node:assert/strict";
import test from "node:test";
import Booking from "../models/Booking.js";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import {
  cancelBooking,
  createBooking,
  createPaymentOrder,
  verifyPayment,
  getBookingById,
} from "../controllers/bookingController.js";
import { validateBookingPayload } from "../utils/bookingValidation.js";

const validBody = {
  movingFrom: " Pune ",
  movingTo: "Mumbai",
  houseType: "2 BHK",
  shiftingDate: "2099-05-20",
  packing: true,
  insurance: true,
  estimatedPrice: 1,
};

function responseCapture() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function mockMethod(t, object, name, implementation) {
  const previous = object[name];
  object[name] = implementation;
  t.after(() => { object[name] = previous; });
}

test("booking validation accepts current choices and computes the existing price policy", () => {
  const result = validateBookingPayload(validBody, new Date("2099-01-01T00:00:00.000Z"));
  assert.equal(result.valid, true);
  assert.deepEqual(result.value, {
    movingFrom: "Pune",
    movingTo: "Mumbai",
    houseType: "2 BHK",
    shiftingDate: "2099-05-20",
    packing: true,
    insurance: true,
    estimatedPrice: 8500,
  });
});

test("booking validation rejects missing, duplicate, past, unsupported, and malformed values", () => {
  const now = new Date("2030-01-02T12:00:00.000Z");
  const cases = [
    [{ ...validBody, movingFrom: "" }, "movingFrom"],
    [{ ...validBody, movingTo: "PUNE" }, "movingTo"],
    [{ ...validBody, shiftingDate: "2029-12-31" }, "shiftingDate"],
    [{ ...validBody, shiftingDate: "2030-02-30" }, "shiftingDate"],
    [{ ...validBody, houseType: "Penthouse" }, "houseType"],
    [{ ...validBody, packing: "yes" }, "packing"],
    [{ ...validBody, insurance: 1 }, "insurance"],
  ];

  for (const [body, field] of cases) {
    const result = validateBookingPayload(body, now);
    assert.equal(result.valid, false);
    assert.ok(result.errors[field], `expected ${field} validation error`);
  }
});

test("booking creation checks account contact and ignores client-calculated totals", async (t) => {
  mockMethod(t, User, "findById", () => ({
    select: async () => ({ name: "Synthetic Customer", email: "customer@example.test", phone: "0000000000" }),
  }));
  let createdBooking;
  mockMethod(t, Booking, "create", async (value) => {
    createdBooking = value;
    return { _id: "synthetic-booking-id", ...value };
  });
  mockMethod(t, Notification, "create", async () => ({}));
  const res = responseCapture();

  await createBooking({ user: { id: "synthetic-customer-id" }, body: validBody }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(createdBooking.user, "synthetic-customer-id");
  assert.equal(createdBooking.movingFrom, "Pune");
  assert.equal(createdBooking.estimatedPrice, 8500);
  assert.equal(res.body.booking.estimatedPrice, 8500);
});

test("booking creation rejects incomplete persisted contact details", async (t) => {
  mockMethod(t, User, "findById", () => ({
    select: async () => ({ name: "Synthetic Customer", email: "customer@example.test", phone: " " }),
  }));
  let createCalls = 0;
  mockMethod(t, Booking, "create", async () => { createCalls += 1; });
  const res = responseCapture();

  await createBooking({ user: { id: "synthetic-customer-id" }, body: validBody }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /contact details/);
  assert.equal(res.body.errors.phone, "A valid account phone is required to book.");
  assert.equal(createCalls, 0);
});

test("cancellation rejects malformed IDs before querying bookings", async (t) => {
  let lookupCalls = 0;
  mockMethod(t, Booking, "findOne", async () => { lookupCalls += 1; return null; });
  const res = responseCapture();

  await cancelBooking({ params: { id: "not-an-object-id" }, user: { id: "synthetic-customer-id" } }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(lookupCalls, 0);
});

test("booking details reject malformed IDs before querying bookings", async (t) => {
  let lookupCalls = 0;
  mockMethod(t, Booking, "findOne", async () => { lookupCalls += 1; return null; });
  const res = responseCapture();

  await getBookingById({ params: { id: "not-an-object-id" }, user: { id: "synthetic-customer-id" } }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, "Invalid booking ID.");
  assert.equal(lookupCalls, 0);
});

test("cancellation preserves status rules and verifies booking ownership", async (t) => {
  const bookingId = "64f000000000000000000001";
  const query = { _id: bookingId, user: "synthetic-customer-id" };
  let receivedQuery;
  let saveCalls = 0;
  mockMethod(t, Booking, "findOne", async (value) => {
    receivedQuery = value;
    return {
      _id: bookingId,
      bookingStatus: "Cancelled",
      async save() { saveCalls += 1; },
    };
  });
  const res = responseCapture();

  await cancelBooking({ params: { id: bookingId }, user: { id: "synthetic-customer-id" } }, res);

  assert.deepEqual(receivedQuery, query);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, "Booking cannot be cancelled");
  assert.equal(saveCalls, 0);
});

test("a valid pending booking can still be cancelled by its owner", async (t) => {
  const bookingId = "64f000000000000000000002";
  let savedStatus;
  mockMethod(t, Booking, "findOne", async () => ({
    _id: bookingId,
    bookingStatus: "Pending",
    async save() { savedStatus = this.bookingStatus; },
  }));
  mockMethod(t, Notification, "create", async () => ({}));
  const res = responseCapture();

  await cancelBooking({ params: { id: bookingId }, user: { id: "synthetic-customer-id" } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(savedStatus, "Cancelled");
  assert.equal(res.body.booking.bookingStatus, "Cancelled");
});

test("local payment order creation returns unavailable without an SDK call", async (t) => {
  const bookingId = "64f000000000000000000003";
  let paymentStatus = "Pending";
  mockMethod(t, Booking, "findOne", async (query) => {
    assert.deepEqual(query, { _id: bookingId, user: "synthetic-customer-id" });
    return { _id: bookingId, estimatedPrice: 6000, get paymentStatus() { return paymentStatus; } };
  });
  const res = responseCapture();

  await createPaymentOrder({ params: { id: bookingId }, user: { id: "synthetic-customer-id" } }, res);

  assert.equal(res.statusCode, 503);
  assert.match(res.body.message, /disabled in local\/demo mode/);
  assert.equal(paymentStatus, "Pending");
});

test("payment verification rejects invalid data and cannot mark local bookings paid", async (t) => {
  let lookupCalls = 0;
  let saved = false;
  const booking = {
    _id: "64f000000000000000000004",
    paymentStatus: "Pending",
    bookingStatus: "Pending",
    async save() { saved = true; },
  };
  mockMethod(t, Booking, "findOne", async (query) => {
    lookupCalls += 1;
    assert.deepEqual(query, {
      razorpayOrderId: "synthetic-order-id",
      user: "synthetic-customer-id",
    });
    return booking;
  });

  const invalidResponse = responseCapture();
  await verifyPayment({ user: { id: "synthetic-customer-id" }, body: {} }, invalidResponse);
  assert.equal(invalidResponse.statusCode, 400);
  assert.equal(lookupCalls, 0);

  const localResponse = responseCapture();
  await verifyPayment({
    user: { id: "synthetic-customer-id" },
    body: {
      razorpay_order_id: "synthetic-order-id",
      razorpay_payment_id: "synthetic-payment-id",
      razorpay_signature: "a".repeat(64),
    },
  }, localResponse);

  assert.equal(localResponse.statusCode, 503);
  assert.equal(lookupCalls, 1);
  assert.equal(saved, false);
  assert.equal(booking.paymentStatus, "Pending");
});
