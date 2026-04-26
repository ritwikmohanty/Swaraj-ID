/**
 * Job Mongoose Model
 * Contractor demand / allocation records
 */

const mongoose = require('mongoose');

const allocationSchema = new mongoose.Schema({
  workerId: { type: String, required: true },
  phone: { type: String, required: true },
  name: { type: String, required: true },
  status: { type: String, default: 'pending', enum: ['pending', 'accepted', 'rejected', 'aadhaar_verified'] },
  notifiedAt: { type: Date, default: Date.now },
  repliedAt: { type: Date, default: null }
}, { _id: false });

const jobSchema = new mongoose.Schema({
  contractorId: { type: String, required: true, default: 'default' },
  city: { type: String, required: true },
  skill: { type: String, required: true },
  budget: { type: Number, required: true },
  count: { type: Number, required: true },
  workers: [allocationSchema],
  status: { type: String, default: 'active', enum: ['active', 'filled', 'cancelled'] },
  jobDate: { type: String, default: null }, // YYYY-MM-DD
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: true });

jobSchema.index({ contractorId: 1 });
jobSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Job', jobSchema);
