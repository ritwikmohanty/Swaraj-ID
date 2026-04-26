/**
 * Internal Event Receiver — Cross-Server Communication Endpoint
 * 
 * Receives events from the IVR server (twillo) via the Event Bridge.
 * Handles:
 *   - skill_resources: Send skill builder YouTube/training links via WhatsApp
 *   - grievance_filed: Log/forward grievance notifications
 *   - rights_info: Send labour rights information via WhatsApp
 * 
 * Security: Validates X-Bridge-Secret header.
 */

const express = require('express');
const router = express.Router();
const twilio = require('twilio');

const BRIDGE_SECRET = process.env.BRIDGE_SECRET || 'civic-bridge-2026';

// ── Auth middleware ──────────────────────────────────────────────────
function validateBridgeSecret(req, res, next) {
  const secret = req.headers['x-bridge-secret'];
  if (secret !== BRIDGE_SECRET) {
    console.warn('[Internal] ✗ Unauthorized event attempt from', req.ip);
    return res.status(403).json({ error: 'Unauthorized' });
  }
  next();
}

// ── Helper: Send WhatsApp message via Twilio ────────────────────────
function sendWhatsApp(toPhone, body) {
  try {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const fromNum = process.env.TWILIO_WHATSAPP_NUMBER || process.env.TWILIO_PHONE_NUMBER;

    if (!accountSid || !authToken || !fromNum) {
      console.log('[Internal/Mock] WhatsApp →', toPhone, '|', body.substring(0, 100) + '...');
      return Promise.resolve({ mock: true });
    }

    const client = twilio(accountSid, authToken);
    const to = toPhone.startsWith('whatsapp:') ? toPhone : `whatsapp:${toPhone}`;
    const from = fromNum.startsWith('whatsapp:') ? fromNum : `whatsapp:${fromNum}`;

    return client.messages.create({ body, from, to })
      .then(msg => {
        console.log(`[Internal] ✓ WhatsApp sent to ${to} — SID: ${msg.sid}`);
        return msg;
      })
      .catch(err => {
        console.error(`[Internal] ✗ WhatsApp to ${to} failed:`, err.message);
        return null;
      });
  } catch (err) {
    console.error('[Internal] sendWhatsApp error:', err.message);
    return Promise.resolve(null);
  }
}

// ── Event Router ─────────────────────────────────────────────────────
router.post('/event', validateBridgeSecret, async (req, res) => {
  const { event, payload, source, timestamp } = req.body;

  console.log(`[Internal] Received event "${event}" from ${source} at ${timestamp}`);

  try {
    switch (event) {

      // ── Skill Builder Resources ───────────────────────────
      case 'skill_resources': {
        const { phone, skillKey, message } = payload;
        if (!phone || !message) {
          return res.status(400).json({ error: 'Missing phone or message' });
        }
        await sendWhatsApp(phone, message);
        console.log(`[Internal] Skill resources (${skillKey}) sent to ${phone}`);
        return res.json({ success: true, event, delivered: true });
      }

      // ── Grievance Filed Notification ──────────────────────
      case 'grievance_filed': {
        const { workerPhone, grievanceId, category, description } = payload;
        if (workerPhone) {
          const ackMsg = `🔴 *Grievance Registered*\n\n`
            + `ID: ${grievanceId}\n`
            + `Category: ${category}\n`
            + `Description: ${description?.substring(0, 200)}\n\n`
            + `Your complaint has been forwarded to the Labour Union.\n`
            + `Track status via Civic Helpline.`;
          await sendWhatsApp(workerPhone, ackMsg);
        }
        console.log(`[Internal] Grievance ${grievanceId} notification delivered`);
        return res.json({ success: true, event, delivered: true });
      }

      // ── Labour Rights Info ─────────────────────────────────
      case 'rights_info': {
        const { phone, message } = payload;
        if (!phone || !message) {
          return res.status(400).json({ error: 'Missing phone or message' });
        }
        await sendWhatsApp(phone, message);
        console.log(`[Internal] Rights info sent to ${phone}`);
        return res.json({ success: true, event, delivered: true });
      }

      // ── Unknown Event ──────────────────────────────────────
      default:
        console.warn(`[Internal] Unknown event type: "${event}"`);
        return res.status(400).json({ error: `Unknown event: ${event}` });
    }
  } catch (err) {
    console.error(`[Internal] Error handling event "${event}":`, err);
    return res.status(500).json({ error: 'Internal error processing event' });
  }
});

// ── Health / Ping ────────────────────────────────────────────────────
router.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'internal-event-receiver', timestamp: new Date().toISOString() });
});

module.exports = router;
