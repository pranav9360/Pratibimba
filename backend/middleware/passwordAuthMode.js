import AppError from "../utils/AppError.js";

export default function requirePasswordAuth(_req, _res, next) {
  if (process.env.GOOGLE_CLIENT_ID) {
    return next(new AppError("Sign in with your approved Google account.", 403));
  }
  next();
}
