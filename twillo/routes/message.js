/**
 * Messaging Routes (SMS + WhatsApp)
 * 
 * Handles incoming text messages AND voice notes sent to the Twilio number.
 * Voice notes are transcribed using Groq Whisper, then processed the same as text.
 * 
 * Conversation flow mirrors the IVR:
 *   1. Worker Registration (voice note or text)
 *   2. Daily Work Logging
 *   3. Wage Dispute
 *   4. Monthly Summary
 *   5. Entitlement Check
 *
 * Twilio webhook: POST /sms  (configure in Twilio Console → Messaging)
 */

const express = require('express');
const twilio = require('twilio');
const MessagingResponse = twilio.twiml.MessagingResponse;

const {
  registerWorker,
  findWorkerByPhone,
  logWork,
  createDispute,
  getMonthlySummary,
  checkEntitlements,
  formatWorkLogSMS,
  formatSummarySMS,
  formatEntitlementSMS
} = require('../services/workerService');

const {
  extractName,
  extractCity,
  extractWorkType,
  extractNumber,
  isWageDispute,
  isMonthlySummary,
  isEntitlementCheck,
  getWorkerAIResponse
} = require('../services/workerGroqService');

const { transcribeVoiceNote } = require('../services/transcriptionService');

const {
  getMessageState,
  initMessageState,
  setStep,
  setData,
  addMessage,
  clearMessageState
} = require('../services/messageState');

const { logCall, logError } = require('../utils/logger');

const router = express.Router();
router.use(express.urlencoded({ extended: true }));

// ── Helper: normalize phone (strip whatsapp: prefix) ────────────────

function normalizePhone(from) {
  if (!from) return '';
  return from.replace(/^whatsapp:/i, '');
}

// ── Helper: reply via TwiML ──────────────────────────────────────────

function reply(res, text) {
  const twiml = new MessagingResponse();
  twiml.message(text);
  res.type('text/xml').send(twiml.toString());
}

// ── Helper: detect intent from text ──────────────────────────────────

function detectMenuChoice(text) {
  if (!text) return null;
  const t = text.toLowerCase().trim();

  // Digit or keyword matching
  if (t === '1' || /\b(register|naya|registration|naam likhao|pehli baar|sign.?up)\b/.test(t)) return 'register';
  if (t === '2' || /\b(kaam|work|log|ghante|aaj ka kaam|darj)\b/.test(t)) return 'log';
  if (t === '3' || isWageDispute(t)) return 'dispute';
  if (t === '4' || isMonthlySummary(t)) return 'summary';
  if (t === '5' || isEntitlementCheck(t)) return 'entitlement';
  if (/\b(menu|reset|shuru|start|hi|hello|namaste)\b/.test(t)) return 'menu';
  if (/\b(help|madad|sahayata)\b/.test(t)) return 'help';

  return null;
}

// =====================================================================
// POST /sms — Main incoming message handler
// =====================================================================

router.post('/', async (req, res) => {
  try {
    const rawFrom = req.body.From || '';
    const from = normalizePhone(rawFrom); // strip whatsapp: prefix for consistent lookups
    const body = (req.body.Body || '').trim();
    const numMedia = parseInt(req.body.NumMedia || '0', 10);
    const messageSid = req.body.MessageSid || '';

    logCall(messageSid, 'message_received', { from, body, numMedia });

    // ── Step 1: Extract text from voice note or use message body ──
    let userText = body;

    if (numMedia > 0) {
      // Check each media attachment for audio
      for (let i = 0; i < numMedia; i++) {
        const mediaUrl = req.body[`MediaUrl${i}`];
        const mediaType = req.body[`MediaContentType${i}`] || '';

        if (mediaType.startsWith('audio/') || mediaType === 'video/mp4') {
          logCall(messageSid, 'voice_note_received', { mediaUrl, mediaType });

          const transcribed = await transcribeVoiceNote(mediaUrl, mediaType);
          if (transcribed) {
            userText = transcribed;
            logCall(messageSid, 'voice_note_transcribed', { text: transcribed });
          } else {
            reply(res,
              'Maaf kijiye, aapka voice note samajh nahi aaya. Kripya dobara bhejein ya text mein likhein.\n\n' +
              'Sorry, could not understand your voice note. Please resend or type your message.'
            );
            return;
          }
          break; // Process first audio only
        }
      }

      // If media but no audio (e.g. image), and no text body
      if (!userText) {
        reply(res,
          'Namaste! Aap text message ya voice note bhej sakte hain.\n\n' +
          'Menu ke liye "hi" ya "menu" likhein.'
        );
        return;
      }
    }

    if (!userText) {
      reply(res,
        'Namaste! Mazdoor Sahayata Helpline mein aapka swagat hai.\n\n' +
        'Menu ke liye "hi" ya "menu" likhein.'
      );
      return;
    }

    // ── Step 2: Process the message through conversation flow ──
    addMessage(from, 'user', userText);

    const responseText = await processMessage(from, userText, messageSid);

    addMessage(from, 'bot', responseText);
    reply(res, responseText);

  } catch (err) {
    logError(req.body?.MessageSid, 'Message processing error', err);
    reply(res, 'Maaf kijiye, kuch technical problem aa gayi. Kripya thodi der baad dobara try karein.');
  }
});

// =====================================================================
// Core message processor — stateful conversation
// =====================================================================

async function processMessage(phone, text, msgSid) {
  let state = getMessageState(phone);

  // First-time user or reset
  if (!state) {
    state = initMessageState(phone);
  }

  const step = state.step;
  const worker = findWorkerByPhone(phone);

  logCall(msgSid, 'processing', { step, hasWorker: !!worker, text });

  // ── Global commands (work from any step) ───────────────────────
  const lowerText = text.toLowerCase().trim();

  if (lowerText === 'menu' || lowerText === 'reset' || lowerText === '0') {
    clearMessageState(phone);
    initMessageState(phone);
    return buildMenuMessage(worker);
  }

  if (lowerText === 'help' || lowerText === 'madad') {
    return 'Aap yeh kar sakte hain:\n' +
      '1 - Naya Registration\n' +
      '2 - Aaj ka kaam darj karein\n' +
      '3 - Paisa nahi mila (Wage Dispute)\n' +
      '4 - Mahine ka hisaab\n' +
      '5 - Yojana jaankari\n' +
      '0 - Main menu\n\n' +
      'Aap voice note bhi bhej sakte hain!';
  }

  // ── Route to the right handler based on step ───────────────────

  switch (step) {
    case 'menu':
      return handleMenu(phone, text, worker, msgSid);

    // Registration flow
    case 'register_name':
      return handleRegisterName(phone, text, msgSid);
    case 'register_city':
      return handleRegisterCity(phone, text, msgSid);
    case 'register_work':
      return handleRegisterWork(phone, text, msgSid);

    // Work logging flow
    case 'log_hours':
      return handleLogHours(phone, text, msgSid);
    case 'log_rate':
      return handleLogRate(phone, text, msgSid);

    // Wage dispute flow
    case 'dispute_days':
      return handleDisputeDays(phone, text, msgSid);

    default:
      // Unknown step — treat as menu
      setStep(phone, 'menu');
      return handleMenu(phone, text, worker, msgSid);
  }
}

// =====================================================================
// Menu Handler
// =====================================================================

function buildMenuMessage(worker) {
  let msg = '';
  if (worker) {
    msg += `Namaste ${worker.name}! (ID: ${worker.workerId})\n\n`;
  } else {
    msg += `Namaste! Mazdoor Sahayata Helpline mein aapka swagat hai.\n\n`;
  }

  msg += '📋 Kya karna hai? Number bhejein:\n\n';
  msg += '1️⃣  Naya Registration\n';
  msg += '2️⃣  Aaj ka kaam darj karein\n';
  msg += '3️⃣  Paisa nahi mila (Dispute)\n';
  msg += '4️⃣  Mahine ka hisaab\n';
  msg += '5️⃣  Yojana jaankari\n\n';
  msg += '🎤 Aap voice note bhi bhej sakte hain!';

  return msg;
}

async function handleMenu(phone, text, worker, msgSid) {
  const choice = detectMenuChoice(text);

  switch (choice) {
    case 'register':
      setStep(phone, 'register_name');
      return '📝 Naya Registration\n\nAapka naam kya hai? Likhein ya voice note bhejein.';

    case 'log':
      if (!worker) {
        setStep(phone, 'register_name');
        return 'Pehle registration karna hoga.\n\nAapka naam kya hai?';
      }
      setStep(phone, 'log_hours');
      return `${worker.name}, aaj kitne ghante kaam kiya?\n\n(Jaise: "8" ya "aath ghante")`;

    case 'dispute':
      if (!worker) {
        setStep(phone, 'register_name');
        return 'Pehle registration karna hoga.\n\nAapka naam kya hai?';
      }
      setStep(phone, 'dispute_days');
      return `${worker.name}, kitne dino ka paisa nahi mila?\n\n(Jaise: "5" ya "paanch din")`;

    case 'summary':
      if (!worker) {
        return 'Aapka registration nahi mila. Pehle "1" bhejein registration ke liye.';
      }
      return handleSummary(phone, msgSid);

    case 'entitlement':
      if (!worker) {
        return 'Aapka registration nahi mila. Pehle "1" bhejein registration ke liye.';
      }
      return handleEntitlements(phone, msgSid);

    case 'help':
    case 'menu':
      return buildMenuMessage(worker);

    default:
      // Try to understand via AI
      return await handleSmartRoute(phone, text, worker, msgSid);
  }
}

// =====================================================================
// 1️⃣ Registration Flow (3 steps: name → city → work type)
// =====================================================================

async function handleRegisterName(phone, text, msgSid) {
  let name = await extractName(text);
  if (!name) name = text.trim();

  setData(phone, { name });
  setStep(phone, 'register_city');

  logCall(msgSid, 'register_name_captured', { name });

  return `Dhanyawad ${name}! 🙏\n\nAap kis shehar mein kaam karte hain?\n\n(Jaise: Mumbai, Pune, Delhi)`;
}

async function handleRegisterCity(phone, text, msgSid) {
  let city = await extractCity(text);
  if (!city) city = text.trim();

  setData(phone, { city });
  setStep(phone, 'register_work');

  logCall(msgSid, 'register_city_captured', { city });

  return `Theek hai, ${city}. 🏙️\n\nAap kaam ka type bataiye:\n\nConstruction, Painting, Plumbing, Ghar ka kaam, Driving, ya koi aur?`;
}

async function handleRegisterWork(phone, text, msgSid) {
  let workType = await extractWorkType(text);
  if (!workType) workType = text.trim();

  const state = getMessageState(phone);
  const name = state?.data?.name || 'Worker';
  const city = state?.data?.city || 'Unknown';

  const { workerId, isNew, worker } = registerWorker(phone, name, city, workType);

  setStep(phone, 'menu');
  setData(phone, { workerId });

  logCall(msgSid, 'worker_registered', { workerId, isNew, name, city, workType });

  let msg = '';
  if (isNew) {
    msg = `✅ Registration complete!\n\n`;
    msg += `👷 Worker ID: ${workerId}\n`;
    msg += `📛 Naam: ${name}\n`;
    msg += `🏙️ Shehar: ${city}\n`;
    msg += `🔨 Kaam: ${workType}\n\n`;
    msg += `Ab aap kaam darj kar sakte hain. "2" bhejein ya voice note bhejein!\n\n`;
    msg += `Menu ke liye "0" bhejein.`;
  } else {
    msg = `✅ Profile update ho gaya!\n\n`;
    msg += `👷 Worker ID: ${workerId}\n`;
    msg += `📛 Naam: ${name}\n`;
    msg += `🏙️ Shehar: ${city}\n`;
    msg += `🔨 Kaam: ${workType}\n\n`;
    msg += `Menu ke liye "0" bhejein.`;
  }

  return msg;
}

// =====================================================================
// 2️⃣ Daily Work Logging (2 steps: hours → rate)
// =====================================================================

async function handleLogHours(phone, text, msgSid) {
  let hours = await extractNumber(text, 'hours');

  if (!hours || hours <= 0 || hours > 24) {
    return 'Samajh nahi aaya. Kitne ghante kaam kiya?\n\n(Jaise: "8" ya "aath")';
  }

  setData(phone, { hours });
  setStep(phone, 'log_rate');

  logCall(msgSid, 'log_hours_captured', { hours });

  return `${hours} ghante. 👍\n\nEk ghante ka rate kya tha? (Rupaye mein)\n\n(Jaise: "100" ya "sau rupaye")`;
}

async function handleLogRate(phone, text, msgSid) {
  let rate = await extractNumber(text, 'rate');

  if (!rate || rate <= 0) {
    return 'Samajh nahi aaya. Ek ghante ka rate kitna tha?\n\n(Jaise: "100" ya "paanch sau")';
  }

  const state = getMessageState(phone);
  const hours = state?.data?.hours || 8;

  const result = logWork(phone, hours, rate);

  setStep(phone, 'menu');

  if (!result) {
    return 'Kaam darj nahi ho paya. Pehle registration karein — "1" bhejein.';
  }

  const earned = result.todayEarning;
  logCall(msgSid, 'work_logged', { hours, rate, earned });

  return `✅ Aaj ka kaam record ho gaya!\n\n` +
    `⏰ Ghante: ${hours}\n` +
    `💰 Rate: ₹${rate}/ghanta\n` +
    `💵 Aaj ki kamai: ₹${earned}\n\n` +
    `Menu ke liye "0" bhejein.`;
}

// =====================================================================
// 3️⃣ Wage Dispute
// =====================================================================

async function handleDisputeDays(phone, text, msgSid) {
  let days = await extractNumber(text, 'days');

  if (!days || days <= 0) {
    return 'Samajh nahi aaya. Kitne dino ka paisa baaki hai?\n\n(Jaise: "5" ya "paanch din")';
  }

  const result = createDispute(phone, days);

  setStep(phone, 'menu');

  if (!result) {
    return 'Dispute darj nahi ho paya. Pehle registration karein — "1" bhejein.';
  }

  const { dispute } = result;
  logCall(msgSid, 'dispute_created', { disputeId: dispute.disputeId, days, dues: dispute.totalDues });

  return `🚨 Wage Dispute darj ho gaya!\n\n` +
    `📋 Complaint ID: ${dispute.disputeId}\n` +
    `📅 Unpaid Days: ${days}\n` +
    `💰 Total Dues: ₹${dispute.totalDues}\n` +
    `📌 Status: Filed\n\n` +
    `Complaint draft:\n${dispute.complaintDraft}\n\n` +
    `Menu ke liye "0" bhejein.`;
}

// =====================================================================
// 4️⃣ Monthly Summary
// =====================================================================

function handleSummary(phone, msgSid) {
  const summary = getMonthlySummary(phone);

  if (!summary || summary.totalDays === 0) {
    return 'Is mahine ka koi kaam record nahi mila.\n\nKaam darj karne ke liye "2" bhejein.';
  }

  logCall(msgSid, 'summary_read', {
    month: summary.month,
    totalDays: summary.totalDays,
    totalEarnings: summary.totalEarnings
  });

  return `📊 Mahine ka Hisaab (${summary.month})\n\n` +
    `👷 ${summary.worker.name} (${summary.worker.workerId})\n` +
    `📅 Kul din: ${summary.totalDays}\n` +
    `⏰ Kul ghante: ${summary.totalHours}\n` +
    `💵 Kul kamai: ₹${summary.totalEarnings}\n` +
    `⏳ Baaki paisa: ₹${summary.pendingDues}\n\n` +
    `Menu ke liye "0" bhejein.`;
}

// =====================================================================
// 5️⃣ Entitlement Check
// =====================================================================

function handleEntitlements(phone, msgSid) {
  const result = checkEntitlements(phone);

  if (!result) {
    return 'Yojana jaankari abhi uplabdh nahi hai. Baad mein try karein.';
  }

  logCall(msgSid, 'entitlements_checked', {
    eligible: result.eligible,
    schemes: result.schemes.map(s => s.name)
  });

  let msg = `📋 Yojana Jaankari\n\n`;
  msg += `${result.worker.name}, aap ${result.eligible} yojanaon ke liye eligible hain:\n\n`;

  result.schemes.forEach((s, i) => {
    msg += `${i + 1}. ${s.nameHi}\n   → ${s.benefitHi}\n\n`;
  });

  if (result.checklist.length > 0) {
    msg += `📄 Zaroori Documents:\n`;
    result.checklist.forEach((d, i) => {
      msg += `${i + 1}. ${d}\n`;
    });
  }

  msg += `\nMenu ke liye "0" bhejein.`;
  return msg;
}

// =====================================================================
// Smart Router — use Groq AI to understand free-form messages
// =====================================================================

async function handleSmartRoute(phone, text, worker, msgSid) {
  // Try to understand what the user wants using AI
  const lowerText = text.toLowerCase();

  // Quick keyword checks before hitting AI
  if (/register|naam|sign.?up|naya/.test(lowerText)) {
    setStep(phone, 'register_name');
    return '📝 Naya Registration\n\nAapka naam kya hai?';
  }

  if (/ghante|hours|kaam kiya|work done|log/.test(lowerText)) {
    if (!worker) {
      setStep(phone, 'register_name');
      return 'Pehle registration karna hoga.\n\nAapka naam kya hai?';
    }
    // Try to extract hours directly from the message
    const hours = await extractNumber(text, 'hours');
    if (hours && hours > 0 && hours <= 24) {
      setData(phone, { hours });
      setStep(phone, 'log_rate');
      return `${hours} ghante. 👍\n\nEk ghante ka rate kya tha? (Rupaye mein)`;
    }
    setStep(phone, 'log_hours');
    return `${worker.name}, aaj kitne ghante kaam kiya?`;
  }

  if (isWageDispute(lowerText)) {
    if (!worker) {
      setStep(phone, 'register_name');
      return 'Pehle registration karna hoga.\n\nAapka naam kya hai?';
    }
    // Try to extract days directly
    const days = await extractNumber(text, 'days');
    if (days && days > 0) {
      const result = createDispute(phone, days);
      if (result) {
        setStep(phone, 'menu');
        const { dispute } = result;
        return `🚨 Wage Dispute darj ho gaya!\n\n` +
          `📋 Complaint ID: ${dispute.disputeId}\n` +
          `📅 Unpaid Days: ${days}\n` +
          `💰 Total Dues: ₹${dispute.totalDues}\n` +
          `📌 Status: Filed\n\n` +
          `Menu ke liye "0" bhejein.`;
      }
    }
    setStep(phone, 'dispute_days');
    return `${worker.name}, kitne dino ka paisa nahi mila?`;
  }

  if (isMonthlySummary(lowerText)) {
    if (!worker) return 'Aapka registration nahi mila. "1" bhejein registration ke liye.';
    return handleSummary(phone, msgSid);
  }

  if (isEntitlementCheck(lowerText)) {
    if (!worker) return 'Aapka registration nahi mila. "1" bhejein registration ke liye.';
    return handleEntitlements(phone, msgSid);
  }

  // Try AI understanding as last resort
  try {
    const aiResponse = await getWorkerAIResponse(
      text,
      'sms_chat',
      worker ? { name: worker.name, workerId: worker.workerId, city: worker.city } : {},
      (getMessageState(phone)?.history || []).slice(-4)
    );

    if (aiResponse) {
      return aiResponse + '\n\nMenu ke liye "0" bhejein.';
    }
  } catch (err) {
    console.error('[Message] AI fallback error:', err.message);
  }

  // Absolute fallback — show menu
  return buildMenuMessage(worker);
}

module.exports = router;
