/**
 * Grievance API Routes
 * REST API for Labour Union to view, manage, and resolve grievances
 */

const express = require('express');
const router = express.Router();
const {
    getGrievances,
    updateGrievanceStatus
} = require('../services/labourRightsGrievanceService');
const { sendWhatsAppMessage } = require('../services/whatsappService');
const { logCall, logError } = require('../utils/logger');

/**
 * GET /grievance - Get all grievances with optional filters
 * Query params: status, category, severity, workerPhone, limit
 */
router.get('/', async (req, res) => {
    try {
        const filters = {
            status: req.query.status || null,
            category: req.query.category || null,
            severity: req.query.severity || null,
            workerPhone: req.query.workerPhone || null,
            limit: parseInt(req.query.limit) || 50
        };

        // Remove null filters
        Object.keys(filters).forEach(k => filters[k] === null && delete filters[k]);

        const grievances = await getGrievances(filters);

        res.json({
            success: true,
            count: grievances.length,
            grievances
        });
    } catch (err) {
        logError(null, 'Failed to fetch grievances', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /grievance/stats - Get grievance statistics for dashboard
 */
router.get('/stats', async (req, res) => {
    try {
        const Grievance = require('../models/Grievance');

        const [total, registered, inProgress, resolved, escalated, critical, high] = await Promise.all([
            Grievance.countDocuments(),
            Grievance.countDocuments({ status: 'registered' }),
            Grievance.countDocuments({ status: 'in_progress' }),
            Grievance.countDocuments({ status: 'resolved' }),
            Grievance.countDocuments({ status: 'escalated' }),
            Grievance.countDocuments({ severity: 'critical' }),
            Grievance.countDocuments({ severity: 'high' })
        ]);

        // Category breakdown
        const categoryBreakdown = await Grievance.aggregate([
            { $group: { _id: '$category', count: { $sum: 1 } } },
            { $sort: { count: -1 } }
        ]);

        // SLA breaches
        const slaBreached = await Grievance.countDocuments({
            status: { $nin: ['resolved', 'closed'] },
            slaDueDate: { $lt: new Date() }
        });

        res.json({
            success: true,
            stats: {
                total,
                registered,
                inProgress,
                resolved,
                escalated,
                critical,
                high,
                slaBreached,
                categoryBreakdown
            }
        });
    } catch (err) {
        logError(null, 'Failed to fetch grievance stats', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * GET /grievance/:grievanceId - Get a specific grievance
 */
router.get('/:grievanceId', async (req, res) => {
    try {
        const Grievance = require('../models/Grievance');
        const grievance = await Grievance.findOne({ grievanceId: req.params.grievanceId });

        if (!grievance) {
            return res.status(404).json({ success: false, error: 'Grievance not found' });
        }

        res.json({ success: true, grievance });
    } catch (err) {
        logError(null, 'Failed to fetch grievance', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * PATCH /grievance/:grievanceId/status - Update grievance status
 * Body: { status, resolution, assignedTo, unionNote }
 */
router.patch('/:grievanceId/status', async (req, res) => {
    try {
        const { status, resolution, assignedTo, unionNote } = req.body;

        const grievance = await updateGrievanceStatus(req.params.grievanceId, {
            status,
            resolution,
            assignedTo,
            unionNote
        });

        if (!grievance) {
            return res.status(404).json({ success: false, error: 'Grievance not found' });
        }

        // If status changed to resolved or escalated, notify worker via WhatsApp
        if ((status === 'resolved' || status === 'escalated' || status === 'assigned') && grievance.workerPhone) {
            try {
                let notifyMsg = '';
                if (status === 'resolved') {
                    notifyMsg = `✅ *Shikayat Update — ${grievance.grievanceId}*\n\nAapki shikayat resolve ho gayi hai!\n\n📋 *Resolution:* ${resolution || 'Resolved by Labour Union'}\n\nAgar aap santusht nahi hain to Labour Helpline 1800-11-0039 pe call karein.\n\n_Nagrik Suvidha — Aapke haq ke liye! 💪_`;
                } else if (status === 'escalated') {
                    notifyMsg = `⚠️ *Shikayat Update — ${grievance.grievanceId}*\n\nAapki shikayat escalate kar di gayi hai.\n\n📋 *Escalated To:* ${grievance.escalatedTo || 'Higher Authority'}\n${unionNote ? `📝 *Note:* ${unionNote}` : ''}\n\nLabour Union aapke saath hai. Jaldi hi solution milega.\n\n_Nagrik Suvidha — Aapke haq ke liye! 💪_`;
                } else if (status === 'assigned') {
                    notifyMsg = `📋 *Shikayat Update — ${grievance.grievanceId}*\n\nAapki shikayat assign ho gayi hai.\n\n👤 *Assigned To:* ${assignedTo || 'Union Representative'}\n\nWoh jaldi aapse contact karenge.\n\n_Nagrik Suvidha — Aapke haq ke liye! 💪_`;
                }

                if (notifyMsg) {
                    await sendWhatsAppMessage(grievance.workerPhone, notifyMsg);
                }
            } catch (whatsappErr) {
                logError(null, 'Failed to send status update WhatsApp', whatsappErr);
            }
        }

        res.json({ success: true, grievance });
    } catch (err) {
        logError(null, 'Failed to update grievance status', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * POST /grievance/:grievanceId/note - Add a union note to a grievance
 * Body: { note, addedBy }
 */
router.post('/:grievanceId/note', async (req, res) => {
    try {
        const { note, addedBy } = req.body;
        const Grievance = require('../models/Grievance');

        const grievance = await Grievance.findOneAndUpdate(
            { grievanceId: req.params.grievanceId },
            {
                $push: {
                    unionNotes: {
                        note: note || '',
                        addedBy: addedBy || 'union_rep'
                    }
                }
            },
            { new: true }
        );

        if (!grievance) {
            return res.status(404).json({ success: false, error: 'Grievance not found' });
        }

        res.json({ success: true, grievance });
    } catch (err) {
        logError(null, 'Failed to add note', err);
        res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
