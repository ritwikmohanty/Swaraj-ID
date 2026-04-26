/**
 * Toli (Gang) Mongoose Model
 * Maps toli name to workers for rating lookup
 */

const mongoose = require('mongoose');

const toliSchema = new mongoose.Schema({
  supervisorPhone: { type: String, required: true },
  toliName: { type: String, required: true },
  workerPhones: [{ type: String }],
  siteLocation: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, { timestamps: true });

// Lookup by toliName (can have multiple tolis with same name from different supervisors)
toliSchema.index({ toliName: 1, supervisorPhone: 1 });
toliSchema.index({ supervisorPhone: 1 });

module.exports = mongoose.model('Toli', toliSchema);
