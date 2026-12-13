import express from "express";
import AppError from "../utils/AppError.js";
import { generateToken } from "../utils/jwt.js";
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
router.post("/switch-role", authenticate, asyncHandler(async (req, res) => {
  const { additionalCoordinator, additionalManager, role: currentRole } = req.user;
  const primaryRole = req.authClaims.actingRole === "audit_coordinator" ? "admin"
    : req.authClaims.actingRole === "prakalpa_manager" ? "audit_coordinator" : currentRole;
  const secondaryRole = primaryRole === "admin" && additionalCoordinator === true ? "audit_coordinator"
    : primaryRole === "audit_coordinator" && additionalManager === true ? "prakalpa_manager" : null;
  const role = req.body?.role;
  if (!secondaryRole || (role !== primaryRole && role !== secondaryRole)) {
    throw new AppError("This role assignment is unavailable.", 403);
  }
  const token = generateToken(req.user._id, req.user.passwordChangedAt, role === secondaryRole ? role : undefined);
  res.json(new ApiResponse(200, "Role switched", { token }));
}));

router.get(
  "/me",
  authenticate,
  me
);
export default router;
