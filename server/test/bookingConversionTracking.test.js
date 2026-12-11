import assert from "node:assert/strict";
import test from "node:test";
import Booking from "../models/Booking.js";
import Notification from "../models/Notification.js";
import User from "../models/User.js";
import {
  createBookingHandler,
  updateBookingStatus,
  verifyPayment,
} from "../controllers/bookingController.js";
import {
  BOOKING_CREATED_EVENT,
  createFlagsmithEvaluationService,
} from "../services/flagsmithEvaluation.js";

const validBody = {
  movingFrom: "Pune",
  movingTo: "Mumbai",
  houseType: "2 BHK",
  shiftingDate: "2099-05-20",
  packing: true,
  insurance: true,
  estimatedPrice: 8500,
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

const testLogger = () => ({ warnings: [], warn(message) { this.warnings.push(message); } });

function mockCustomerLookup(t, overrides = {}) {
  mockMethod(t, User, "findById", () => ({
    select: async () => ({
      name: "Synthetic Customer",
      email: "customer@example.test",
      phone: "0000000000",
      ...overrides,
    }),
  }));
}

// --- Service level ---------------------------------------------------------

test("trackBookingCreated emits one booking_created event with whitelisted metadata", () => {
  const calls = [];
  const service = createFlagsmithEvaluationService({
    isStaging: false,
    logger: testLogger(),
    client: {
      trackEvent(event, opts) { calls.push([event, opts]); },
    },
  });

  const result = service.trackBookingCreated("synthetic-customer-id", {
    bookingId: "64f000000000000000000001",
    email: "customer@example.test",
    estimatedPrice: 8500,
  });

  assert.equal(result, true);
  assert.equal(BOOKING_CREATED_EVENT, "booking_created");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [
    "booking_created",
    {
      identifier: "synthetic-customer-id",
      metadata: { bookingId: "64f000000000000000000001" },
    },
  ]);
});

test("trackBookingCreated never throws when the SDK client throws, even in staging", () => {
  const logger = testLogger();
  const service = createFlagsmithEvaluationService({
    isStaging: true,
    logger,
    client: {
      trackEvent() { throw new Error("synthetic SDK failure detail"); },
    },
  });

  assert.equal(service.trackBookingCreated("synthetic-customer-id", { bookingId: "b1" }), false);
  assert.deepEqual(logger.warnings, ["[Flagsmith] booking_created tracking failed."]);
  assert.equal(logger.warnings.some((m) => m.includes("synthetic SDK failure detail")), false);
});

test("trackBookingCreated skips invalid identifiers without calling the client", () => {
  const logger = testLogger();
  let calls = 0;
  const service = createFlagsmithEvaluationService({
    isStaging: false,
    logger,
    client: { trackEvent() { calls += 1; } },
  });

  for (const identifier of [undefined, null, "", "   ", 123]) {
    assert.equal(service.trackBookingCreated(identifier, { bookingId: "b1" }), false);
  }
  assert.equal(calls, 0);
  assert.equal(logger.warnings.length, 5);
});


// --- Controller level ------------------------------------------------------

test("createBooking emits exactly one tracking invocation attributed to the verified identity", async (t) => {
  mockCustomerLookup(t);
  mockMethod(t, Booking, "create", async (value) => ({ _id: "64f000000000000000000002", ...value }));
  let notificationCalls = 0;
  mockMethod(t, Notification, "create", async () => { notificationCalls += 1; });

  const trackCalls = [];
  const handler = createBookingHandler({
    trackBookingCreated: (identifier, metadata) => { trackCalls.push([identifier, metadata]); },
  });
  const res = responseCapture();

  await handler(
    {
      user: { id: "synthetic-customer-id" },
      body: { ...validBody, user: "spoofed-user-id", userId: "spoofed-user-id" },
    },
    res,
  );

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.booking.user, "synthetic-customer-id");
  assert.equal(trackCalls.length, 1);
  assert.deepEqual(trackCalls[0], [
    "synthetic-customer-id",
    { bookingId: "64f000000000000000000002" },
  ]);
  assert.equal(notificationCalls, 1);
});

test("createBooking does not track on payload validation failure", async (t) => {
  mockCustomerLookup(t);
  let createCalls = 0;
  mockMethod(t, Booking, "create", async () => { createCalls += 1; });

  const trackCalls = [];
  const handler = createBookingHandler({ trackBookingCreated: (...a) => trackCalls.push(a) });
  const res = responseCapture();

  await handler(
    { user: { id: "synthetic-customer-id" }, body: { ...validBody, movingFrom: "" } },
    res,
  );

  assert.equal(res.statusCode, 400);
  assert.equal(createCalls, 0);
  assert.equal(trackCalls.length, 0);
});

test("createBooking does not track when persisted contact details are incomplete", async (t) => {
  mockCustomerLookup(t, { phone: " " });
  let createCalls = 0;
  mockMethod(t, Booking, "create", async () => { createCalls += 1; });

  const trackCalls = [];
  const handler = createBookingHandler({ trackBookingCreated: (...a) => trackCalls.push(a) });
  const res = responseCapture();

  await handler({ user: { id: "synthetic-customer-id" }, body: validBody }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(createCalls, 0);
  assert.equal(trackCalls.length, 0);
});

test("createBooking does not track when Booking.create fails", async (t) => {
  mockCustomerLookup(t);
  mockMethod(t, Booking, "create", async () => { throw new Error("synthetic DB failure"); });
  let notificationCalls = 0;
  mockMethod(t, Notification, "create", async () => { notificationCalls += 1; });

  const trackCalls = [];
  const handler = createBookingHandler({ trackBookingCreated: (...a) => trackCalls.push(a) });
  const res = responseCapture();

  await handler({ user: { id: "synthetic-customer-id" }, body: validBody }, res);

  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.body, { success: false, message: "Unable to create booking." });
  assert.equal(trackCalls.length, 0);
  assert.equal(notificationCalls, 0);

test("createBooking preserves the 201 response when the tracker throws (failure isolation)", async (t) => {
  mockCustomerLookup(t);
  mockMethod(t, Booking, "create", async (value) => ({ _id: "64f000000000000000000003", ...value }));
  mockMethod(t, Notification, "create", async () => ({}));

  const handler = createBookingHandler({
    trackBookingCreated: () => { throw new Error("synthetic tracker failure"); },
  });
  const res = responseCapture();

  await handler({ user: { id: "synthetic-customer-id" }, body: validBody }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.booking._id, "64f000000000000000000003");
});

test("payment verification and status updates preserve existing behavior without tracking", async (t) => {
  // verifyPayment: local/demo mode must return 503 before any tracking point.
  mockMethod(t, Booking, "findOne", async () => ({ paymentStatus: "Pending" }));
  const paymentRes = responseCapture();
  await verifyPayment(
    {
      user: { id: "synthetic-customer-id" },
      body: {
        razorpay_order_id: "synthetic-order-id",
        razorpay_payment_id: "synthetic-payment-id",
        razorpay_signature: "a".repeat(64),
      },
    },
    paymentRes,
  );
  assert.equal(paymentRes.statusCode, 503);

  // updateBookingStatus: existing status flow unchanged (Delivered has no
  // booking_created emission; the single call site is in createBookingHandler).
  const booking = {
    _id: "64f000000000000000000004",
    bookingStatus: "Pending",
    async save() {},
  };
  mockMethod(t, Booking, "findById", async () => booking);
  const statusRes = responseCapture();
  await updateBookingStatus(
    { params: { id: booking._id }, body: { bookingStatus: "Delivered" } },
    statusRes,
  );
  assert.equal(statusRes.statusCode, 200);
  assert.equal(booking.bookingStatus, "Delivered");
});

});
