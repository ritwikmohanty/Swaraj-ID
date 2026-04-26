const mongoose = require('mongoose');

const grievanceSchema = new mongoose.Schema({
    grievanceId: {
        type: String,
        unique: true
    },
    // Worker info
    workerPhone: {
        type: String,
        required: true
    },
    workerName: {
        type: String,
        default: 'Unknown'
    },
    // Grievance details
    category: {
        type: String,
        required: true,
        enum: [
            'wages_not_paid',
            'workplace_injury',
            'unsafe_conditions',
            'wrongful_termination',
            'overtime_not_paid',
            'discrimination',
            'child_labour',
            'contractor_exploitation',
            'no_id_card',
            'other'
        ]
    },
    categoryLabel: {
        type: String,
        default: null
    },
    description: {
        type: String,
        required: true
    },
    employerName: {
        type: String,
        default: null
    },
    workLocation: {
        type: String,
        default: null
    },
    severity: {
        type: String,
        enum: ['low', 'medium', 'high', 'critical'],
        default: 'medium'
    },
    // Status tracking
    status: {
        type: String,
        enum: ['registered', 'assigned', 'in_progress', 'resolved', 'escalated', 'closed'],
        default: 'registered'
    },
    assignedTo: {
        type: String,
        default: null
    },
    // Resolution
    resolution: {
        type: String,
        default: null
    },
    resolvedAt: {
        type: Date,
        default: null
    },
    // Escalation
    escalatedTo: {
        type: String,
        default: null
    },
    escalatedAt: {
        type: Date,
        default: null
    },
    // Communication
    acknowledgementSent: {
        type: Boolean,
        default: false
    },
    whatsappAckSid: {
        type: String,
        default: null
    },
    // Call metadata
    callSid: {
        type: String,
        default: null
    },
    transcript: {
        type: String,
        default: null
    },
    language: {
        type: String,
        default: 'hi-IN'
    },
    // Union notes
    unionNotes: [{
        note: String,
        addedBy: String,
        addedAt: { type: Date, default: Date.now }
    }],
    // SLA tracking
    slaDueDate: {
        type: Date,
        default: null
    },
    slaBreached: {
        type: Boolean,
        default: false
    }
}, {
    timestamps: true
});

// Index for quick lookups
grievanceSchema.index({ workerPhone: 1 });
grievanceSchema.index({ status: 1 });
grievanceSchema.index({ category: 1 });
grievanceSchema.index({ severity: 1 });
grievanceSchema.index({ createdAt: -1 });

// Auto-generate grievance ID before save
grievanceSchema.pre('save', function(next) {
    if (!this.grievanceId) {
        const timestamp = Date.now().toString(36).toUpperCase();
        const random = Math.random().toString(36).substring(2, 6).toUpperCase();
        this.grievanceId = `GRV-${timestamp}-${random}`;
    }
    // Set SLA due date based on severity
    if (!this.slaDueDate && this.severity) {
        const slaDays = {
            critical: 1,
            high: 3,
            medium: 7,
            low: 10
        };
        const days = slaDays[this.severity] || 7;
        this.slaDueDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    }
    next();
});

module.exports = mongoose.model('Grievance', grievanceSchema);
