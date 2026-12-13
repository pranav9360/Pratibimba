import jwt from "jsonwebtoken";

export const generateToken = (userId, passwordChangedAt = null, actingRole) =>
  jwt.sign(
    { id: userId, passwordVersion: passwordChangedAt?.getTime() ?? 0, ...(actingRole ? { actingRole } : {}) },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN,
    }
  );
