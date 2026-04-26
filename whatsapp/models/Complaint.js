/**
 * Complaint Mongoose Model
 * Formal grievance/complaint records for workers
 * 
 * Different from Dispute model (wage disputes only) — 
 * this covers all complaint types: harassment, unsafe conditions,
 * child labour, discrimination, etc.
 */

const mongoose = require('mongoose');

const complaintSchema = new mongoose.Schema({
  complaintId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  // Worker details
  workerId: { type: String, default: null },
  workerName: { type: String, required: true },
  phone: { type: String, required: true, index: true },

  // Complaint details
  type: {
    type: String,
    required: true,
    enum: [
      'underpayment', 'nonPayment', 'unsafe', 'harassment',
      'childLabour', 'discrimination', 'noContract', 'overtime',
      'wrongTermination', 'other'
    ]
  },
  description: { type: String, required: true },
  severity: {
    type: String,
    default: 'medium',
    enum: ['low', 'medium', 'high', 'critical']
  },

  // Accused / context
  contractorName: { type: String, default: null },
  location: { type: String, default: null },
  amountOwed: { type: Number, default: null },
  durationDays: { type: Number, default: null },

  // Status tracking
  status: {
    type: String,
    default: 'filed',
    enum: ['filed', 'acknowledged', 'investigating', 'escalated', 'resolved', 'closed']
  },

  // Union / authority assignment
  assignedUnion: { type: String, default: null },
  assignedContactPhone: { type: String, default: null },

  // Notification tracking
  acknowledgementSent: { type: Boolean, default: false },
  unionNotified: { type: Boolean, default: false },

  // Escalation history
  escalationHistory: [{
    action: String,
    from: String,
    to: String,
    note: String,
    date: { type: Date, default: Date.now }
  }],

  // Legal reference (auto-populated from constants)
  legalBasis: { type: String, default: null },
  penalty: { type: String, default: null },
  escalationPath: { type: String, default: null },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: true });

// Indexes for efficient queries
complaintSchema.index({ status: 1 });
complaintSchema.index({ type: 1 });
complaintSchema.index({ severity: 1 });
complaintSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Complaint', complaintSchema);
