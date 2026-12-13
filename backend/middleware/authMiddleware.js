import jwt from "jsonwebtoken";

import User from "../models/User.js";

import AppError from "../utils/AppError.js";

import asyncHandler from "./asyncHandler.js";
import { isPasswordSessionCurrent } from "../utils/passwordSessions.js";

const authenticate = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (
    !authHeader ||
    !authHeader.startsWith("Bearer ")
  ) {
    throw new AppError(
      "Authentication required",
      401
    );
  }

  const token = authHeader.split(" ")[1];

  const decoded = jwt.verify(
    token,
    process.env.JWT_SECRET
  );

  const user = await User.findById(decoded.id);

  if (!user) {
    throw new AppError(
      "User not found",
      401
    );
  }

  if (!user.active) {
    throw new AppError(
      "Account is inactive",
      403
    );
  }

  if (!isPasswordSessionCurrent(user, decoded)) {
    throw new AppError("Your password has changed. Please sign in again.", 401);
  }

  if (decoded.actingRole === "prakalpa_manager") {
    if (user.role !== "audit_coordinator" || user.additionalManager !== true) {
      throw new AppError("This role assignment is no longer available. Sign in again.", 403);
    }
    req.user = { ...user.toObject(), role: "prakalpa_manager" };
  } else if (decoded.actingRole === "audit_coordinator") {
    if (user.role !== "admin" || user.additionalCoordinator !== true) {
      throw new AppError("This role assignment is no longer available. Sign in again.", 403);
    }
    req.user = { ...user.toObject(), role: "audit_coordinator" };
  } else {
    req.user = user;
  }
  req.authClaims = decoded;

  next();
});

export default authenticate;
