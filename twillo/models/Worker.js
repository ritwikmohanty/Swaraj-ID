const mongoose = require('mongoose');

const ledgerSchema = new mongoose.Schema({
    date: { type: String, required: true },
    hours: { type: Number, required: true },
    dailyRate: { type: Number, required: true },
    earnings: { type: Number, required: true },
    workDescription: { type: String, default: null },
    employerName: { type: String, default: null },
    siteLocation: { type: String, default: null },
    loggedVia: { type: String, default: 'voice_call' },
    callSid: { type: String, default: null }
});

const workerSchema = new mongoose.Schema({
    workerId: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true },
    city: { type: String, required: true },
    workType: { type: String, required: true }, 
    workTypeLabel: { type: String, required: true },
    age: { type: Number, required: true },
    aadhaarLast4: { type: String, required: true },
    registrationDate: { type: Date, default: Date.now },
    totalDaysWorked: { type: Number, default: 0 },
    totalEarnings: { type: Number, default: 0 },
    pendingDues: { type: Number, default: 0 },
    ledger: [ledgerSchema]
}, { timestamps: true });

module.exports = mongoose.model('Worker', workerSchema);
