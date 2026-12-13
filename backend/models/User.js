import { passwordlessProvisioning } from "../utils/passwordlessProvisioning.js";
import { isValidNewPassword, PASSWORD_POLICY_MESSAGE } from "../../shared/password-policy.mjs";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    phone: {
      type: String,
      trim: true,
      default: "",
    },

    googleSubject: { type: String, select: false },

    password: {
      type: String,
      required: () => !passwordlessProvisioning(),
      minlength: 8,
      select: false,
    },

    role: {
      type: String,
      required: true,
      enum: [
        "super_admin",
        "admin",
        "audit_coordinator",
        "auditor",
        "prakalpa_manager",
      ],
    },

    coordinatorAuditAreas: { type: [String], default: [] },

    additionalCoordinator: { type: Boolean, default: false },

    additionalManager: { type: Boolean, default: false },

    designation: { type: String, enum: ["", "Pramukh", "Pradhanacharya"], default: "" },

    prakalpa: {
      type: String,
      default: "",
      trim: true,
    },

    assignedPrakalpas: {
      type: [String],
      default: [],
    },

    passwordChangedAt: { type: Date, default: null },

    active: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
    },
    toObject: {
      virtuals: true,
    },
  }
);

userSchema.virtual("createdDate").get(function () {
  return this.createdAt;
});

userSchema.path("password").validate(function(value) { return !this.isModified("password") || isValidNewPassword(value); }, PASSWORD_POLICY_MESSAGE);

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();

  const salt = await bcrypt.genSalt(12);

  this.password = await bcrypt.hash(this.password, salt);

  next();
});

userSchema.methods.comparePassword = async function (password) {
  return bcrypt.compare(password, this.password);
};

export default mongoose.model("User", userSchema);