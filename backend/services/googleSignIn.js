import { OAuth2Client } from "google-auth-library";
import User from "../models/User.js";
import AppError from "../utils/AppError.js";
import { generateToken } from "../utils/jwt.js";

const google = new OAuth2Client();

export async function signInWithGoogle(credential) {
  const audience = process.env.GOOGLE_CLIENT_ID;
  if (!audience) throw new AppError("Google sign-in is not configured.", 503);
  if (typeof credential !== "string" || !credential || credential.length > 8192) {
    throw new AppError("A Google credential is required.", 400);
  }

  let profile;
  try {
    const ticket = await google.verifyIdToken({ idToken: credential, audience });
    profile = ticket.getPayload();
  } catch {
    throw new AppError("Google sign-in could not be verified. Please try again.", 401);
  }

  const email = profile?.email?.trim().toLowerCase();
  if (!email || !profile.sub || profile.email_verified !== true ||
      (!profile.hd && !email.endsWith("@gmail.com"))) {
    throw new AppError("Use your approved Google Workspace or Gmail account.", 403);
  }

  const user = await User.findOneAndUpdate({
    email,
    active: true,
    $or: [{ googleSubject: null }, { googleSubject: profile.sub }],
  }, { $set: { googleSubject: profile.sub } }, { new: true, timestamps: false });
  if (!user) throw new AppError("This Google account is not approved for Pratibimba.", 403);
  return { token: generateToken(user._id, user.passwordChangedAt), user };
}
