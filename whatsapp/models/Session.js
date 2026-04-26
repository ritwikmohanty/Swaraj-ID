/**
 * Session Mongoose Model
 * Persists conversation state (message/voice) across restarts
 */

const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, unique: true },
  type: { type: String, required: true, enum: ['message', 'voice'] },
  step: { type: String, default: 'IDLE' },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  lastActivity: { type: Date, default: Date.now },
  ttl: { type: Number, default: 30 * 60 * 1000 } // 30 min in ms
}, { timestamps: true });

sessionSchema.index({ lastActivity: 1 }); // For TTL cleanup

module.exports = mongoose.model('Session', sessionSchema);
