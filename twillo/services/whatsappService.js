const twilio = require('twilio');
const { logError } = require('../utils/logger');

let twilioClient = null;

function getClient() {
    if (!twilioClient && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
        twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
    }
    return twilioClient;
}

/**
 * Sends a WhatsApp message with an optional media URL (like a PDF).
 */
async function sendWhatsAppMessage(toPhone, messageBody, mediaUrl = null) {
    const client = getClient();
    if (!client) {
        console.log('[Mock WhatsApp] To:', toPhone, '| Msg:', messageBody, '| Media:', mediaUrl);
        return true;
    }

    const fromNumber = process.env.TWILIO_WHATSAPP_NUMBER || 'whatsapp:+14155238886';
    const toNumber = toPhone.startsWith('whatsapp:') ? toPhone : `whatsapp:${toPhone}`;

    try {
        const messageOpts = {
            from: fromNumber,
            to: toNumber,
            body: messageBody
        };

        if (mediaUrl) {
            messageOpts.mediaUrl = [mediaUrl];
        }

        const result = await client.messages.create(messageOpts);
        console.log(`[WhatsApp] Sent successfully to ${toNumber}. SID: ${result.sid}`);
        return result;
    } catch (err) {
        logError(null, `Failed to send WhatsApp to ${toNumber}`, err);
        return null;
    }
}

module.exports = {
    sendWhatsAppMessage
};
