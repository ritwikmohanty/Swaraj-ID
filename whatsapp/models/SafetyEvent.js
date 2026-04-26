/**
 * SafetyEvent Model — Unified Agent 3 record
 * Covers: heat complaints, symptom reports, SOS, accidents,
 * safety checks, housing grievances, BOCW claims
 */

const mongoose = require('mongoose');

const safetyEventSchema = new mongoose.Schema({
  type: {
    type: String,
    required: true,
    enum: ['heat_complaint', 'symptom_report', 'sos', 'accident', 'safety_check', 'housing_grievance', 'bocw_claim']
  },
  phone: { type: String, required: true, index: true },
  workerId: { type: String, default: null },
  workerName: { type: String, default: null },
  site: { type: String, default: null },

  // Flexible details object — varies by type
  details: { type: mongoose.Schema.Types.Mixed, default: {} },

  // Alert / severity info
  severity: { type: String, enum: ['mild', 'moderate', 'severe', 'critical', null], default: null },
  alertLevel: { type: String, enum: ['SAFE', 'YELLOW', 'ORANGE', 'RED', null], default: null },

  // Status tracking
  status: { type: String, default: 'recorded', enum: ['recorded', 'in_progress', 'resolved', 'escalated'] },
  resolvedAt: { type: Date, default: null },

  // Media (photos, voice notes from incident reports)
  mediaUrls: [{ type: String }],

  // BOCW PDF link
  pdfUrl: { type: String, default: null },

  // For collective escalation counters
  escalatedToAgent4: { type: Boolean, default: false }
}, {
  timestamps: true
});

// Indexes for common queries
safetyEventSchema.index({ type: 1, createdAt: -1 });
safetyEventSchema.index({ site: 1, type: 1, createdAt: -1 });  // collective threshold checks

module.exports = mongoose.model('SafetyEvent', safetyEventSchema);
