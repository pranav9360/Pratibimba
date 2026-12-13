import mongoose from "mongoose";

const assignmentSchema = new mongoose.Schema({
  // The deterministic ID enforces a single owner even on concurrent requests.
  _id: { type: String, required: true },
  locationId: { type: mongoose.Schema.Types.ObjectId, ref: "Location", required: true },
  sublocation: { type: String, default: "" },
  auditArea: { type: String, required: true },
  auditeeId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });

export default mongoose.model("AuditeeAssignment", assignmentSchema);
