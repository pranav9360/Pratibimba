import assert from "node:assert/strict";
import test from "node:test";
import { OAuth2Client } from "google-auth-library";
import User from "../models/User.js";
import { signInWithGoogle } from "../services/googleSignIn.js";

test("Google sign-in requires a verified Google account matching an active approved user", async (t) => {
  const originalClientId = process.env.GOOGLE_CLIENT_ID;
  const originalSecret = process.env.JWT_SECRET;
  const originalExpiry = process.env.JWT_EXPIRES_IN;
  process.env.GOOGLE_CLIENT_ID = "test-client";
  process.env.JWT_SECRET = "test-secret";
  process.env.JWT_EXPIRES_IN = "1h";
  t.after(() => {
    for (const [key, value] of Object.entries({
      GOOGLE_CLIENT_ID: originalClientId,
      JWT_SECRET: originalSecret,
      JWT_EXPIRES_IN: originalExpiry,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  let profile = { email: "Manager@example.org", email_verified: true, hd: "example.org", sub: "google-user" };
  const verify = t.mock.method(OAuth2Client.prototype, "verifyIdToken", async () => ({ getPayload: () => profile }));
  const approved = { _id: "approved-user", role: "prakalpa_manager" };
  const lookup = t.mock.method(User, "findOneAndUpdate", async () => approved);
  assert.equal((await signInWithGoogle("valid")).user, approved);
  assert.deepEqual(verify.mock.calls[0].arguments[0], { idToken: "valid", audience: "test-client" });
  assert.deepEqual(lookup.mock.calls[0].arguments[0], {
    email: "manager@example.org",
    active: true,
    $or: [{ googleSubject: null }, { googleSubject: "google-user" }],
  });
  lookup.mock.mockImplementation(async () => null);
  await assert.rejects(signInWithGoogle("valid"), { statusCode: 403 });

  profile = { ...profile, email_verified: false };
  await assert.rejects(signInWithGoogle("valid"), { statusCode: 403 });
  assert.equal(lookup.mock.callCount(), 2);
});
