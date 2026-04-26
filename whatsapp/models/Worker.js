/**
 * Worker Mongoose Model
 * Swaraj-ID worker profiles with ratings from supervisor toli flow
 */

const mongoose = require('mongoose');

const ratingSchema = new mongoose.Schema({
  skillTag: { type: String, default: 'General' },
  skillScore: { type: Number, required: true },
  safetyScore: { type: Number, default: null },
  date: { type: String, required: true },
  supervisorPhone: { type: String, default: null },
  toliName: { type: String, default: null },
  flagged: { type: Boolean, default: false },
  flagReason: { type: String, default: null },
  createdAt: { type: Date, default: Date.now }
}, { _id: false });

const workLogSchema = new mongoose.Schema({
  date: { type: String, required: true },
  hours: { type: Number, required: true },
  rate: { type: Number, required: true },
  earned: { type: Number, required: true },
  paid: { type: Boolean, default: false },
  loggedAt: { type: Date, default: Date.now }
}, { _id: false });

const workerSchema = new mongoose.Schema({
  workerId: { type: String, required: true, unique: true },
  phone: { type: String, required: true, unique: true },
  name: { type: String, required: true, default: 'Unknown' },
  city: { type: String, required: true, default: 'Unknown' },
  workType: { type: String, required: true, default: 'general' },
  walletAddress: { type: String, default: null },
  supervisorPhone: { type: String, default: null },
  toliName: { type: String, default: null },
  aadhaarLast4: { type: String, default: null },
  ratings: [ratingSchema],
  workLog: [workLogSchema],
  disputes: [{ type: String }],
  lastJobDate: { type: Date, default: null },
  swarajScore: { type: Number, default: 500 },
  registeredAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: true });

// Index for fairness queue: city + lastJobDate + swarajScore
workerSchema.index({ city: 1, lastJobDate: 1, swarajScore: -1 });
workerSchema.index({ 'ratings.skillTag': 1 });

module.exports = mongoose.model('Worker', workerSchema);
