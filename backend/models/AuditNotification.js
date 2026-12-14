import mongoose from "mongoose";

const schema = new mongoose.Schema({
  _id: String,
  event: { type: String, required: true },
  reference: String,
  recipient: String,
  name: String,
  message: mongoose.Schema.Types.Mixed,
  status: { type: String, enum: ["queued", "sending", "sent", "failed", "missing", "skipped"], required: true },
  sentAt: Date,
  testRecipient: String,
  error: String,
}, { timestamps: true });

schema.index({ status: 1, createdAt: 1 });
export default mongoose.model("AuditNotification", schema);
