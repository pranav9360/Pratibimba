import mongoose from "mongoose";

const entry = new mongoose.Schema({
  prakalpa: { type: String, required: true },
  location: { type: String, required: true },
  sublocation: { type: String, default: "" },
  auditAreas: { type: [String], required: true },
  coordinatorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
}, { _id: false });

const schema = new mongoose.Schema({
  _id: { type: Number, required: true },
  revision: { type: Number, required: true },
  status: { type: String, enum: ["draft", "published"], required: true },
  entries: { type: [entry], required: true },
}, { timestamps: true });

export default mongoose.model("AnnualAuditScope", schema);
