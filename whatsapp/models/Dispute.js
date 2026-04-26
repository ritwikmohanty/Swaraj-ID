/**
 * Dispute Mongoose Model
 * Wage dispute records
 */

const mongoose = require('mongoose');

const disputeSchema = new mongoose.Schema({
  disputeId: { type: String, required: true, unique: true },
  workerId: { type: String, required: true },
  workerName: { type: String, required: true },
  phone: { type: String, required: true },
  unpaidDays: { type: Number, required: true },
  totalDues: { type: Number, required: true },
  avgRate: { type: Number, required: true },
  status: { type: String, default: 'open', enum: ['open', 'resolved', 'closed'] },
  complaintDraft: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: true });

disputeSchema.index({ status: 1 });

module.exports = mongoose.model('Dispute', disputeSchema);
