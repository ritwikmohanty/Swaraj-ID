/**
 * Skill Progress Mongoose Model
 * Tracks worker progress through 5-day micro-lessons and quiz for Skill Builder (Agent 5).
 */

const mongoose = require('mongoose');

const quizScoreSchema = new mongoose.Schema({
  day: { type: Number, required: true },
  score: { type: Number, required: true },
  passed: { type: Boolean, required: true },
  timestamp: { type: Date, default: Date.now }
}, { _id: false });

const skillProgressSchema = new mongoose.Schema({
  phone: { type: String, required: true },
  skillKey: { type: String, required: true },
  currentDay: { type: Number, default: 1 },
  quizScores: [quizScoreSchema],
  totalScore: { type: Number, default: 0 },
  certified: { type: Boolean, default: false },
  certIssuedAt: { type: Date, default: null },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: true });

skillProgressSchema.index({ phone: 1, skillKey: 1 }, { unique: true });

module.exports = mongoose.model('SkillProgress', skillProgressSchema);
