import mongoose from "mongoose";

const schema = new mongoose.Schema({
  _id: String,
  enabled: { type: Boolean, default: false },
  ncDays: { type: Number, default: 30, min: 1, max: 730 },
  ofiDays: { type: Number, default: 60, min: 1, max: 730 },
  reminderDays: { type: Number, default: 9, min: 1, max: 729 },
  disabledEvents: { type: [String], default: [] },
  templates: { type: Map, of: String, default: {} },
  enabledAt: Date,
  lastQuarterDigest: String,
}, { timestamps: true });

export default mongoose.model("AuditNotificationSettings", schema);
