import mongoose from "mongoose";

const schema = new mongoose.Schema({
  year: Number, prakalpa: String, location: String, sublocation: String, area: String,
  coordinator: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  sme: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  decision: { type: String, enum: ["pending", "available", "unavailable"], default: "pending" },
  quarter: { type: Number, enum: [1, 2, 3, 4], default: null },
  remarks: { type: String, maxlength: 500, default: "" },
}, { timestamps: true });

schema.index({ year: 1, prakalpa: 1, location: 1, sublocation: 1, area: 1, coordinator: 1, sme: 1 }, { unique: true });
export default mongoose.model("AuditAvailabilityRequest", schema);
