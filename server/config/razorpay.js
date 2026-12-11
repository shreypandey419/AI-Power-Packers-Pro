import Razorpay from "razorpay";

export function isExplicitPaymentEnvironment(env = process.env) {
  const environment = env.APP_ENV?.trim().toLowerCase();
  return environment === "staging" || environment === "production";
}

export function createRazorpayClient(env = process.env, RazorpayConstructor = Razorpay) {
  if (!isExplicitPaymentEnvironment(env)) return null;
  if (!env.RAZORPAY_KEY_ID?.trim() || !env.RAZORPAY_KEY_SECRET?.trim()) return null;

  return new RazorpayConstructor({
    key_id: env.RAZORPAY_KEY_ID,
    key_secret: env.RAZORPAY_KEY_SECRET,
  });
}

// Local development/demo has no payment client, even if unrelated credentials
// happen to be present in the process environment.
const razorpay = createRazorpayClient();

export default razorpay;
