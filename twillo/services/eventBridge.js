/**
 * Event Bridge — Cross-Server Communication
 * 
 * Lets the IVR server (twillo) send events to the WhatsApp server.
 * Events are delivered via HTTP POST to the WhatsApp server's /internal/event endpoint.
 * 
 * Usage:
 *   const { emitEvent } = require('./services/eventBridge');
 *   await emitEvent('skill_resources', { phone: '+91...', skill: 'driving', message: '...' });
 */

const WHATSAPP_SERVER = process.env.WHATSAPP_SERVER_URL || 'http://localhost:3002';
const BRIDGE_SECRET = process.env.BRIDGE_SECRET || 'civic-bridge-2026';

/**
 * Send an event to the WhatsApp server
 * @param {string} eventType - Event type (e.g. 'skill_resources', 'grievance_filed', 'rights_info')
 * @param {object} payload - Event data
 * @returns {object|null} Response from WhatsApp server, or null on failure
 */
async function emitEvent(eventType, payload) {
  const url = `${WHATSAPP_SERVER}/internal/event`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Secret': BRIDGE_SECRET
      },
      body: JSON.stringify({
        event: eventType,
        payload,
        source: 'ivr-server',
        timestamp: new Date().toISOString()
      }),
      signal: AbortSignal.timeout(5000)
    });

    if (!response.ok) {
      console.error(`[EventBridge] Failed to emit "${eventType}": HTTP ${response.status}`);
      return null;
    }

    const result = await response.json();
    console.log(`[EventBridge] ✓ Event "${eventType}" delivered to WhatsApp server`);
    return result;
  } catch (err) {
    // Non-blocking — log and continue
    console.error(`[EventBridge] ✗ Could not reach WhatsApp server for "${eventType}":`, err.message);
    return null;
  }
}

/**
 * Convenience: Send skill builder resources to a worker's WhatsApp
 */
async function sendSkillResources(phone, skillKey, message) {
  return emitEvent('skill_resources', { phone, skillKey, message });
}

/**
 * Convenience: Notify about a new grievance filed
 */
async function notifyGrievanceFiled(grievanceData) {
  return emitEvent('grievance_filed', grievanceData);
}

/**
 * Convenience: Send labour rights info to WhatsApp
 */
async function sendRightsInfo(phone, message) {
  return emitEvent('rights_info', { phone, message });
}

module.exports = {
  emitEvent,
  sendSkillResources,
  notifyGrievanceFiled,
  sendRightsInfo,
  WHATSAPP_SERVER,
  BRIDGE_SECRET
};
