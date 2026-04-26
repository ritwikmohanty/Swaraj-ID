const mongoose = require('mongoose');

const disputeSchema = new mongoose.Schema({
    disputeId: { type: String, required: true, unique: true },
    workerId: { type: String, required: true },
    workerPhone: { type: String, required: true },
    workerName: { type: String, required: true },
    dateCreated: { type: Date, default: Date.now },
    unpaidDays: { type: Number, required: true },
    employerName: { type: String, required: true },
    employerPhone: { type: String, default: null },
    siteLocation: { type: String, default: null },
    totalDue: { type: Number, required: true },
    status: { type: String, default: 'open' }, // 'open', 'resolved'
    callSid: { type: String, default: null }
}, { timestamps: true });

module.exports = mongoose.model('Dispute', disputeSchema);
