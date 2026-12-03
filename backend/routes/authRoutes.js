import express from "express";
import asyncHandler from "../middleware/asyncHandler.js";
import requirePasswordAuth from "../middleware/passwordAuthMode.js";
import { signInWithGoogle } from "../services/googleSignIn.js";
import ApiResponse from "../utils/ApiResponse.js";
import authenticate from "../middleware/authMiddleware.js";
import {
  loginRateLimiter,
  forgotPasswordRateLimiter,
  verifyOtpRateLimiter,
  resetPasswordRateLimiter
} from "../middleware/authRateLimit.js";
import {
  login,
  forgotPassword,
  verifyOtp,
  resetPassword,
  me
} from "../controllers/authController.js";

import {
  loginValidator,
  forgotPasswordValidator,
  otpValidator,
  resetPasswordValidator
} from "../validators/authValidator.js";

const router = express.Router();

router.post("/google", loginRateLimiter, asyncHandler(async (req, res) => {
  const result = await signInWithGoogle(req.body?.credential);
  res.json(new ApiResponse(200, "Login successful", result));
}));

router.post(
  "/login",
  requirePasswordAuth,
  loginRateLimiter,
  loginValidator,
  login
);

router.post(
  "/forgot-password",
  requirePasswordAuth,
  forgotPasswordRateLimiter,
  forgotPasswordValidator,
  forgotPassword
);

router.post(
  "/verify-otp",
  requirePasswordAuth,
  verifyOtpRateLimiter,
  otpValidator,
  verifyOtp
);

router.post(
  "/reset-password",
  requirePasswordAuth,
  resetPasswordRateLimiter,
  resetPasswordValidator,
  resetPassword
);
router.get(
  "/me",
  authenticate,
  me
);
export default router;
