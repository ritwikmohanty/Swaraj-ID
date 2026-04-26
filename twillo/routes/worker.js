/**
 * Worker IVR Routes
 * Complete voice-based IVR for daily-wage workers:
 *   1. Voice Registration (onboarding)
 *   2. Daily Work Logging
 *   3. Wage Dispute Filing
 *   4. Monthly Summary
 *   5. Entitlement / Scheme Check
 *
 * All interactions are in Hindi (Roman script) via Twilio speech-to-text.
 * Groq Llama 3.3 70B is used for entity extraction from natural speech.
 */

const express = require('express');
const twilio = require('twilio');
const VoiceResponse = twilio.twiml.VoiceResponse;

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

const {
  initCallState,
  updateCallState,
  addToTranscript,
  getCallState,
  clearCallState,
  setPendingAction,
  clearPendingAction
} = require('../services/conversationState');
const { logCall, logTranscript, logError } = require('../utils/logger');
const { sanitizeForTwiML } = require('../utils/twimlHelpers');

const workerService = require('../services/workerService');
const workerGroq = require('../services/workerGroqService');
const { generateWorkerSummaryPDF } = require('../services/pdfGenerator');
const { sendWhatsAppMessage } = require('../services/whatsappService');

const router = express.Router();
router.use(express.urlencoded({ extended: true }));

// ── Twilio SMS helper ────────────────────────────────────────────────

function sendSMS(to, body) {
  try {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_PHONE_NUMBER;
    if (!accountSid || !authToken || !from) return;

    const client = twilio(accountSid, authToken);
    client.messages.create({ body, from, to }).then(msg => {
      console.log(`[SMS] Sent to ${to}: ${msg.sid}`);
    }).catch(err => {
      console.error(`[SMS] Failed to ${to}:`, err.message);
    });
  } catch (err) {
    console.error('[SMS] Error:', err.message);
  }
}

// ── TTS helper ───────────────────────────────────────────────────────

function say(response, text) {
  response.say({ voice: 'Polly.Aditi', language: 'hi-IN' }, sanitizeForTwiML(text, 'hi-IN'));
}

function gather(response, action, timeout = 8) {
  return response.gather({
    input: 'dtmf speech',
    timeout,
    language: 'hi-IN',
    speechTimeout: 'auto',
    action,
    method: 'POST'
  });
}

// =====================================================================
// 1️⃣  WORKER MAIN MENU  —  /worker
// =====================================================================

// NOTE: single merged handler — combines initCallState + worker greeting
// (original simple flow) with language detection + gatherSay (advanced AI flow).
// Sub-routes /worker/menu-select (simple DTMF) and /worker/select (AI flow)
// are both kept for backward compatibility.

// ── Menu Selection ───────────────────────────────────────────────────

router.post('/menu-select', (req, res) => {
  const callSid = req.body.CallSid;
  const digits = req.body.Digits || '';
  const speech = req.body.SpeechResult || '';
  const input = digits || speech;
  logTranscript(callSid, 'user', input);

  const response = new VoiceResponse();

  // Determine selection
  let route = null;
  if (digits === '1' || /registr|naya|naam|naya card|pehli baar/.test(speech.toLowerCase())) {
    route = '/worker/register-name';
  } else if (digits === '2' || /kaam darj|ghante|aaj ka kaam|log|work/.test(speech.toLowerCase())) {
    route = '/worker/log-start';
  } else if (digits === '3' || isWageDispute(speech)) {
    route = '/worker/dispute-start';
  } else if (digits === '4' || isMonthlySummary(speech)) {
    route = '/worker/summary';
  } else if (digits === '5' || isEntitlementCheck(speech)) {
    route = '/worker/entitlements';
  }

  if (route) {
    response.redirect(route);
  } else {
    say(response, 'Maaf kijiye, samajh nahi aaya. Kripya ek se paanch tak number dabayein.');
    response.redirect('/worker');
  }

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// 1️⃣  WORKER ONBOARDING (Voice Registration)
// =====================================================================

// Step 1: Ask name
router.post('/register-name', (req, res) => {
  const callSid = req.body.CallSid;
  updateCallState(callSid, { workerFlow: 'register_name' });

  const response = new VoiceResponse();
  const prompt = 'Naya registration shuru karte hain. Aapka naam kya hai?';
  say(response, prompt);
  addToTranscript(callSid, 'bot', prompt);

  gather(response, '/worker/register-name-capture');

  say(response, 'Kripya apna naam boliye.');
  response.redirect('/worker/register-name');

  res.type('text/xml').send(response.toString());
});

// Step 2: Capture name → Ask city
router.post('/register-name-capture', async (req, res) => {
  const callSid = req.body.CallSid;
  const speech = req.body.SpeechResult || req.body.Digits || '';
  logTranscript(callSid, 'user', speech);

  // Extract name using Groq
  let name = await extractName(speech);
  if (!name) name = speech.trim(); // fallback to raw speech

  updateCallState(callSid, { workerFlow: 'register_city', workerName: name });
  addToTranscript(callSid, 'bot', `Naam: ${name}`);

  const response = new VoiceResponse();
  const prompt = `Dhanyawad ${name}. Aap kis shehar mein kaam karte hain?`;
  say(response, prompt);
  addToTranscript(callSid, 'bot', prompt);

  gather(response, '/worker/register-city-capture');

  say(response, 'Kripya apne shehar ka naam boliye.');
  response.redirect('/worker/register-name');

  res.type('text/xml').send(response.toString());
});

// Step 3: Capture city → Ask work type
router.post('/register-city-capture', async (req, res) => {
  const callSid = req.body.CallSid;
  const speech = req.body.SpeechResult || req.body.Digits || '';
  logTranscript(callSid, 'user', speech);

  let city = await extractCity(speech);
  if (!city) city = speech.trim();

  updateCallState(callSid, { workerFlow: 'register_work', workerCity: city });

  const response = new VoiceResponse();
  const prompt = `Theek hai, ${city}. Aap kaam ka type bataiye — jaise construction, painting, plumbing, ghar ka kaam, driving, ya koi aur.`;
  say(response, prompt);
  addToTranscript(callSid, 'bot', prompt);

  gather(response, '/worker/register-work-capture');

  say(response, 'Kripya apne kaam ka type boliye.');
  response.redirect('/worker/register-city-capture');

  res.type('text/xml').send(response.toString());
});

// Step 4: Capture work type → Create profile
router.post('/register-work-capture', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const speech = req.body.SpeechResult || req.body.Digits || '';
  logTranscript(callSid, 'user', speech);

  let workType = await extractWorkType(speech);
  if (!workType) workType = speech.trim();

  const state = getCallState(callSid);
  const name = state?.workerName || 'Worker';
  const city = state?.workerCity || 'Unknown';

  // Register the worker
  const result = registerWorker({ phone: from, name, city, workType });
  const worker = result.worker;
  const workerId = worker ? worker.workerId : null;

  logCall(callSid, 'worker_registered', { workerId, created: result.created, name, city, workType });

  const response = new VoiceResponse();

  if (result.created) {
    const msg = `Bahut badhiya! Aapka registration ho gaya. Aapka Worker ID hai ${workerId}. Naam: ${name}, Shehar: ${city}, Kaam: ${workType}. Yeh jaankari aapko SMS par bhi bhej di jaayegi.`;
    say(response, msg);
    addToTranscript(callSid, 'bot', msg);

    // Send SMS
    sendSMS(from, `Mazdoor Sahayata - Registration\nWorker ID: ${workerId}\nNaam: ${name}\nShehar: ${city}\nKaam: ${workType}\nRegistration complete!`);
  } else {
    const msg = `Aapka profile update ho gaya. Worker ID: ${workerId}. Naam: ${name}, Shehar: ${city}, Kaam: ${workType}.`;
    say(response, msg);
    addToTranscript(callSid, 'bot', msg);
  }

  // Back to menu
  say(response, 'Kya aap kuch aur karna chahte hain? Main menu ke liye koi bhi number dabayein, ya phone rakh dein.');
  gather(response, '/worker/menu-select');
  response.redirect('/worker/end');

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// 2️⃣  DAILY WORK LOGGING
// =====================================================================

// Step 1: Check if registered, then ask hours
router.post('/log-start', (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const worker = findWorkerByPhone(from);

  const response = new VoiceResponse();

  if (!worker) {
    say(response, 'Aapka registration nahi mila. Pehle registration karna hoga. Main aapko registration par le jaata hoon.');
    response.redirect('/worker/register-name');
    res.type('text/xml').send(response.toString());
    return;
  }

  updateCallState(callSid, { workerFlow: 'log_hours', workerId: worker.workerId });

  const prompt = `${worker.name}, aaj kitne ghante kaam kiya?`;
  say(response, prompt);
  addToTranscript(callSid, 'bot', prompt);

  gather(response, '/worker/log-hours-capture');

  say(response, 'Kripya ghante bataiye, jaise aath ghante ya das ghante.');
  response.redirect('/worker/log-start');

  res.type('text/xml').send(response.toString());
});

// Step 2: Capture hours → Ask daily rate
router.post('/log-hours-capture', async (req, res) => {
  const callSid = req.body.CallSid;
  const speech = req.body.SpeechResult || req.body.Digits || '';
  logTranscript(callSid, 'user', speech);

  let hours = await extractNumber(speech, 'hours');
  if (!hours || hours <= 0 || hours > 24) hours = 8; // sensible default

  updateCallState(callSid, { workerFlow: 'log_rate', workerHours: hours });

  const response = new VoiceResponse();
  const prompt = `Theek hai, ${hours} ghante. Ab bataiye, aaj ka din ka rate kya tha? Matlab ek ghante ka kitna rupaya?`;
  say(response, prompt);
  addToTranscript(callSid, 'bot', prompt);

  gather(response, '/worker/log-rate-capture');

  say(response, 'Kripya rate bataiye, jaise sau rupaye ya paanch sau rupaye.');
  response.redirect('/worker/log-hours-capture');

  res.type('text/xml').send(response.toString());
});

// Step 3: Capture rate → Log work → Confirm
router.post('/log-rate-capture', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const speech = req.body.SpeechResult || req.body.Digits || '';
  logTranscript(callSid, 'user', speech);

  let rate = await extractNumber(speech, 'rate');
  if (!rate || rate <= 0) rate = 100; // fallback

  const state = getCallState(callSid);
  const hours = state?.workerHours || 8;

  const result = logWork(from, hours, rate);

  const response = new VoiceResponse();

  if (result) {
    const earned = result.todayEarning;
    const msg = `Aaj ka ${hours} ghante ka kaam record ho gaya. Rate ${rate} rupaye per ghanta. Aaj ki kamai ${earned} rupaye record ho gayi.`;
    say(response, msg);
    addToTranscript(callSid, 'bot', msg);

    logCall(callSid, 'work_logged', { hours, rate, earned });

    // Send SMS confirmation
    sendSMS(from, formatWorkLogSMS(result.entry, result.worker));
  } else {
    say(response, 'Maaf kijiye, kaam darj nahi ho paya. Kripya pehle registration karein.');
    response.redirect('/worker/register-name');
    res.type('text/xml').send(response.toString());
    return;
  }

  say(response, 'Kya aap kuch aur karna chahte hain?');
  gather(response, '/worker/menu-select');
  response.redirect('/worker/end');

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// 3️⃣  WAGE DISPUTE MODE
// =====================================================================

// Step 1: Ask how many days unpaid
router.post('/dispute-start', (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const worker = findWorkerByPhone(from);

  const response = new VoiceResponse();

  if (!worker) {
    say(response, 'Aapka registration nahi mila. Pehle registration karna hoga.');
    response.redirect('/worker/register-name');
    res.type('text/xml').send(response.toString());
    return;
  }

  updateCallState(callSid, { workerFlow: 'dispute_days', workerId: worker.workerId });

  const prompt = `${worker.name}, aapko kitne dino ka paisa nahi mila? Kripya din ki sankhya bataiye.`;
  say(response, prompt);
  addToTranscript(callSid, 'bot', prompt);

  gather(response, '/worker/dispute-days-capture');

  say(response, 'Kripya kitne din ka paisa baaki hai, woh bataiye.');
  response.redirect('/worker/dispute-start');

  res.type('text/xml').send(response.toString());
});

// Step 2: Capture days → Calculate → Generate complaint → Confirm
router.post('/dispute-days-capture', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const speech = req.body.SpeechResult || req.body.Digits || '';
  logTranscript(callSid, 'user', speech);

  let days = await extractNumber(speech, 'days');
  if (!days || days <= 0) days = 1;

  const result = createDispute(from, days);

  const response = new VoiceResponse();

  if (result) {
    const { dispute, worker } = result;
    const msg = `Aapki complaint darj ho gayi. Complaint ID: ${dispute.disputeId}. ${days} dino ka baaki paisa: ${dispute.totalDues} rupaye. Aapka complaint message SMS aur WhatsApp par bhej diya jaayega.`;
    say(response, msg);
    addToTranscript(callSid, 'bot', msg);

    logCall(callSid, 'dispute_created', {
      disputeId: dispute.disputeId,
      unpaidDays: days,
      totalDues: dispute.totalDues
    });

    // Send SMS with complaint draft
    sendSMS(from,
      `Wage Dispute Complaint\n` +
      `Complaint ID: ${dispute.disputeId}\n` +
      `Worker: ${worker.name} (${worker.workerId})\n` +
      `Unpaid Days: ${days}\n` +
      `Total Dues: Rs. ${dispute.totalDues}\n` +
      `Status: Filed\n\n` +
      dispute.complaintDraft
    );
  } else {
    say(response, 'Maaf kijiye, complaint darj nahi ho payi. Kripya pehle registration karein.');
    response.redirect('/worker/register-name');
    res.type('text/xml').send(response.toString());
    return;
  }

  say(response, 'Kya aap kuch aur karna chahte hain?');
  gather(response, '/worker/menu-select');
  response.redirect('/worker/end');

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// 4️⃣  MONTHLY WORK SUMMARY
// =====================================================================

router.post('/summary', (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const worker = findWorkerByPhone(from);

  const response = new VoiceResponse();

  if (!worker) {
    say(response, 'Aapka registration nahi mila. Pehle registration karna hoga.');
    response.redirect('/worker/register-name');
    res.type('text/xml').send(response.toString());
    return;
  }

  const summary = getMonthlySummary(from);

  if (!summary || summary.totalDays === 0) {
    say(response, `${worker.name}, is mahine ka koi kaam record nahi mila. Pehle kaam darj karein option do se.`);
  } else {
    const msg = `${worker.name}, aapka mahine ka hisaab: ` +
      `Kul ${summary.totalDays} din kaam kiya. ` +
      `Kul ${summary.totalHours} ghante. ` +
      `Kul kamai ${summary.totalEarnings} rupaye. ` +
      `Baaki paisa ${summary.pendingDues} rupaye.`;
    say(response, msg);
    addToTranscript(callSid, 'bot', msg);

    logCall(callSid, 'summary_read', {
      month: summary.month,
      totalDays: summary.totalDays,
      totalEarnings: summary.totalEarnings,
      pendingDues: summary.pendingDues
    });

    // Send SMS summary
    sendSMS(from, formatSummarySMS(summary));
  }

  say(response, 'Kya aap kuch aur karna chahte hain?');
  gather(response, '/worker/menu-select');
  response.redirect('/worker/end');

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// 5️⃣  ENTITLEMENT / SCHEME CHECK
// =====================================================================

router.post('/entitlements', (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const worker = findWorkerByPhone(from);

  const response = new VoiceResponse();

  if (!worker) {
    say(response, 'Aapka registration nahi mila. Pehle registration karna hoga.');
    response.redirect('/worker/register-name');
    res.type('text/xml').send(response.toString());
    return;
  }

  const result = checkEntitlements(from);

  if (!result) {
    say(response, 'Maaf kijiye, yojana jaankari abhi uplabdh nahi hai.');
  } else {
    // Read out top schemes
    let msg = `${worker.name}, aap ${result.eligible} sarkaari yojanaon ke liye eligible ho sakte hain. `;

    result.schemes.slice(0, 3).forEach((scheme, i) => {
      msg += `${i + 1}. ${scheme.nameHi}, isme ${scheme.benefitHi}. `;
    });

    if (result.schemes.length > 3) {
      msg += `Aur ${result.schemes.length - 3} aur yojanaein hain. `;
    }

    // Construction worker welfare board special mention
    const bocw = result.schemes.find(s => s.name.includes('BOCW'));
    if (bocw) {
      msg += 'Aap Construction Worker Welfare Board ke liye eligible ho sakte hain. Iske liye 90 din ka kaam ka proof, contractor certificate, aur age proof chahiye. ';
    }

    msg += 'Poori jaankari SMS par bhej di jaayegi.';

    say(response, msg);
    addToTranscript(callSid, 'bot', msg);

    logCall(callSid, 'entitlements_checked', {
      eligible: result.eligible,
      schemes: result.schemes.map(s => s.name)
    });

    // Send SMS with full entitlement details
    sendSMS(from, formatEntitlementSMS(result));
  }

  say(response, 'Kya aap kuch aur karna chahte hain?');
  gather(response, '/worker/menu-select');
  response.redirect('/worker/end');

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// 🔚  END CALL
// =====================================================================

router.post('/end', (req, res) => {
  const callSid = req.body.CallSid;
  const response = new VoiceResponse();

  say(response, 'Dhanyawad! Mazdoor Sahayata Helpline aapki seva mein hamesha tayar hai. Apna khayal rakhiye. Namaste!');
  response.hangup();

  logCall(callSid, 'worker_call_ended', {});

  res.type('text/xml').send(response.toString());
});

// ── Call Status Webhook ─────────────────────────────────────────────

router.post('/call-status', (req, res) => {
  const callSid = req.body.CallSid;
  const status = req.body.CallStatus;
  logCall(callSid, 'worker_call_status', { status });

  if (['completed', 'failed', 'busy', 'no-answer'].includes(status)) {
    clearCallState(callSid);
  }

  res.status(200).send('OK');
});

// ── Helper: build a Gather + Say TwiML ───────────────────────────────

function gatherSay(response, text, language, action) {
  const safe = sanitizeForTwiML(text, language);
  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 10,
    language: language,
    speechTimeout: 'auto',
    action,
    method: 'POST'
  });
  gather.say({ voice: 'Polly.Aditi', language }, safe);
}

// ── POST /worker — Merged main menu handler ──────────────────────────

router.post('/', (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const existingState = getCallState(callSid);
  const language = existingState?.language || 'hi-IN';

  // Initialize call state on first visit
  if (!existingState) {
    initCallState(callSid, { callerNumber: from, workerFlow: 'menu' });
  }
  logCall(callSid, 'worker_call_started', { from });
  updateCallState(callSid, { workerSubMenu: true });

  const response = new VoiceResponse();

  // Greet returning workers by name (from simple flow)
  const worker = findWorkerByPhone(from);
  if (worker && !existingState) {
    response.say({ voice: 'Polly.Aditi', language },
      sanitizeForTwiML(`Namaste ${worker.name}! Mazdoor Sahayata Helpline mein aapka swagat hai. Aapka Worker ID hai ${worker.workerId}.`, language));
  } else if (!existingState) {
    response.say({ voice: 'Polly.Aditi', language },
      sanitizeForTwiML('Namaste! Mazdoor Sahayata Helpline mein aapka swagat hai.', language));
  }

  // Bilingual menu (from advanced AI flow)
  const menuText = language === 'hi-IN'
    ? 'Nagrik Suvidha Helpline mein aapka swagat hai. Ek dabayein naya registration ke liye. Do dabayein aaj ka kaam record karne ke liye. Teen dabayein agar paisa nahi mila. Char dabayein mahine ka hisaab sunne ke liye. Paanch dabayein yojana eligibility check ke liye. Zero dabayein dubara sunne ke liye.'
    : 'Welcome to the Civic Access Helpline. Press 1 for new registration. Press 2 to log today\'s work. Press 3 for wage dispute. Press 4 for monthly summary. Press 5 for entitlement check. Press 0 to listen again.';

  addToTranscript(callSid, 'bot', menuText);

  // Use gatherSay for advanced AI flow (/worker/select)
  gatherSay(response, menuText, language, '/worker/select');

  response.say({ voice: 'Polly.Aditi', language },
    language === 'hi-IN' ? 'Kripya ek se paanch tak koi number dabayein.' : 'Please press a number from 1 to 5.');
  response.redirect('/worker');

  res.type('text/xml');
  res.send(response.toString());
});

// ── POST /worker/select — Flow selection (DTMF) ─────────────────────

router.post('/select', async (req, res) => {
  const callSid = req.body.CallSid;
  const digits = req.body.Digits || '';
  const state = getCallState(callSid);
  const language = state?.language || 'hi-IN';
  const phone = state?.callerNumber || req.body.From;

  logCall(callSid, 'worker_flow_selected', { digits });

  const response = new VoiceResponse();

  if (digits === '0') {
    updateCallState(callSid, { workerSubMenu: false, workerFlow: null, workerStep: 0, workerCollected: {} });
    response.redirect('/worker');
    res.type('text/xml');
    return res.send(response.toString());
  }

  const flowMap = { '1': 'onboarding', '2': 'daily_log', '3': 'dispute', '4': 'summary', '5': 'entitlement' };
  const flow = flowMap[digits];

  if (!flow) {
    response.say({ voice: 'Polly.Aditi', language },
      language === 'hi-IN' ? 'Kripya ek se paanch tak number dabayein.' : 'Please press 1 to 5.');
    response.redirect('/worker');
    res.type('text/xml');
    return res.send(response.toString());
  }

  // Initialize worker flow state
  updateCallState(callSid, { workerFlow: flow, workerStep: 0, workerCollected: {} });

  // For flows that need registration, check it
  if (['daily_log', 'dispute', 'summary', 'entitlement'].includes(flow)) {
    const worker = await workerService.findWorkerByPhone(phone);
    if (!worker) {
      const msg = language === 'hi-IN'
        ? 'Aapka registration nahi mila. Pehle registration karna hoga. Main aapko registration mein le jaata hoon.'
        : 'You are not registered yet. I will take you to registration.';
      response.say({ voice: 'Polly.Aditi', language }, msg);
      addToTranscript(callSid, 'bot', msg);
      updateCallState(callSid, { workerFlow: 'onboarding', workerStep: 0, workerCollected: {} });
      response.redirect('/worker/process');
      res.type('text/xml');
      return res.send(response.toString());
    }
    updateCallState(callSid, { workerProfile: worker });
  }

  // For onboarding, check if already registered
  if (flow === 'onboarding') {
    const existing = await workerService.findWorkerByPhone(phone);
    if (existing) {
      const msg = language === 'hi-IN'
        ? `Aapka pehle se registration hai. Aapka Worker ID hai ${existing.workerId}. Aapka naam ${existing.name} hai. Kya aap kuch aur karna chahte hain?`
        : `You are already registered. Your Worker ID is ${existing.workerId}. Your name is ${existing.name}. Would you like to do something else?`;
      response.say({ voice: 'Polly.Aditi', language }, msg);
      addToTranscript(callSid, 'bot', msg);
      response.redirect('/worker');
      res.type('text/xml');
      return res.send(response.toString());
    }
  }

  // For summary and entitlement, handle immediately (single-turn)
  if (flow === 'summary' || flow === 'entitlement') {
    response.redirect('/worker/process-single');
    res.type('text/xml');
    return res.send(response.toString());
  }

  // For multi-turn flows, redirect to process
  response.redirect('/worker/process');
  res.type('text/xml');
  res.send(response.toString());
});

// ── POST /worker/process — Multi-turn AI flow (onboarding/daily_log/dispute) ──

router.post('/process', async (req, res) => {
  const callSid = req.body.CallSid;
  const speechResult = req.body.SpeechResult || '';
  const digits = req.body.Digits || '';
  const state = getCallState(callSid);
  const language = state?.language || 'hi-IN';
  const phone = state?.callerNumber || req.body.From;

  if (digits === '0') {
    updateCallState(callSid, { workerFlow: null, workerStep: 0, workerCollected: {} });
    const response = new VoiceResponse();
    response.redirect('/worker');
    res.type('text/xml');
    return res.send(response.toString());
  }

  const flow = state?.workerFlow;
  const step = state?.workerStep || 0;
  const collected = state?.workerCollected || {};
  const userInput = speechResult || digits;

  if (userInput) {
    logTranscript(callSid, 'user', userInput);
    addToTranscript(callSid, 'user', userInput);
  }

  const workerProfile = state?.workerProfile || await workerService.findWorkerByPhone(phone);
  const totalSteps = workerGroq.getFlowTotalSteps(flow);

  // Call Groq AI for this step
  const aiResult = await workerGroq.getWorkerAIResponse(
    flow, step, userInput, workerProfile, collected,
    state?.transcript || [], language, null
  );

  const response = new VoiceResponse();

  if (!aiResult) {
    const fallback = language === 'hi-IN'
      ? 'Kshama karein, kuch gadbad ho gayi. Kripya dobara boliye.'
      : 'Sorry, something went wrong. Please try again.';
    response.say({ voice: 'Polly.Aditi', language }, fallback);
    gatherSay(response, '', language, '/worker/process');
    res.type('text/xml');
    return res.send(response.toString());
  }

  // Process extracted data
  const field = workerGroq.getFlowFieldAtStep(flow, step);
  let advanceStep = false;

  if (field && aiResult.extracted && aiResult.extracted[field] !== null && aiResult.extracted[field] !== undefined) {
    collected[field] = aiResult.extracted[field];
    updateCallState(callSid, { workerCollected: collected });
    advanceStep = true;
  }

  // Speak AI response
  if (aiResult.spoken) {
    response.say({ voice: 'Polly.Aditi', language, interruptible: true }, sanitizeForTwiML(aiResult.spoken, language));
    addToTranscript(callSid, 'bot', aiResult.spoken);
  }

  const nextStep = advanceStep ? step + 1 : step;

  // Check if flow is complete
  if (nextStep >= totalSteps) {
    // Flow complete — execute action
    await handleFlowComplete(flow, phone, collected, callSid, state, language, response, workerProfile);
  } else {
    // Continue to next step
    updateCallState(callSid, { workerStep: nextStep });

    // Ask next question via AI (pre-fetch)
    const nextAI = await workerGroq.getWorkerAIResponse(
      flow, nextStep, null, workerProfile, collected,
      state?.transcript || [], language, null
    );

    if (nextAI && nextAI.spoken) {
      gatherSay(response, nextAI.spoken, language, '/worker/process');
      addToTranscript(callSid, 'bot', nextAI.spoken);
    } else {
      gatherSay(response, language === 'hi-IN' ? 'Kripya bataiye.' : 'Please tell me.', language, '/worker/process');
    }
  }

  res.type('text/xml');
  res.send(response.toString());
});


// ── POST /worker/process-single — Single-turn flows (summary/entitlement) ──

router.post('/process-single', async (req, res) => {
  const callSid = req.body.CallSid;
  const state = getCallState(callSid);
  const language = state?.language || 'hi-IN';
  const phone = state?.callerNumber || req.body.From;
  const flow = state?.workerFlow;
  const workerProfile = await workerService.findWorkerByPhone(phone);

  const response = new VoiceResponse();

  if (!workerProfile) {
    response.say({ voice: 'Polly.Aditi', language },
      language === 'hi-IN' ? 'Aapka registration nahi mila.' : 'Registration not found.');
    response.redirect('/worker');
    res.type('text/xml');
    return res.send(response.toString());
  }

  let extraData;
  if (flow === 'summary') {
    extraData = await workerService.getMonthlySummary(phone);
  } else if (flow === 'entitlement') {
    extraData = await workerService.checkEntitlements(phone);
  }

  const aiResult = await workerGroq.getWorkerAIResponse(
    flow, 0, null, workerProfile, {},
    state?.transcript || [], language, extraData
  );

  if (aiResult && aiResult.spoken) {
    response.say({ voice: 'Polly.Aditi', language, interruptible: true },
      sanitizeForTwiML(aiResult.spoken, language));
    addToTranscript(callSid, 'bot', aiResult.spoken);
  } else {
    const fallback = flow === 'summary'
      ? (language === 'hi-IN' ? 'Is mahine ka koi kaam record nahi hai.' : 'No work records found for this month.')
      : (language === 'hi-IN' ? 'Aapki eligibility jaanch ho rahi hai.' : 'Checking your eligibility.');
    response.say({ voice: 'Polly.Aditi', language }, fallback);
  }

  // Ask if they want more
  const followUp = language === 'hi-IN'
    ? 'Kya aap kuch aur jaanna chahte hain? Zero dabayein worker menu ke liye.'
    : 'Do you want to know anything else? Press 0 for worker menu.';
  gatherSay(response, followUp, language, '/worker/process-followup');
  addToTranscript(callSid, 'bot', followUp);

  // Background async processing for summary (PDF + WhatsApp)
  if (flow === 'summary' && workerProfile && extraData) {
    (async () => {
      try {
        const pdfFileName = await generateWorkerSummaryPDF(workerProfile, extraData);
        const publicPdfUrl = `${process.env.NGROK_URL}/pdfs/${pdfFileName}`;

        const textBody = language === 'hi-IN'
          ? `Namaste ${workerProfile.name}, aapka is mahine ka kaam ka summary report PDF yahan hai. Total Kamai: ₹${extraData.totalEarnings}. Baki Pesa: ₹${extraData.pendingDues}.`
          : `Hi ${workerProfile.name}, here is your monthly work summary PDF. Total Earnings: ₹${extraData.totalEarnings}. Pending Dues: ₹${extraData.pendingDues}.`;

        await sendWhatsAppMessage(phone, textBody, publicPdfUrl);
      } catch (err) {
        logError(callSid, 'Summary WhatsApp generation failed', err);
      }
    })();
  }

  res.type('text/xml');
  res.send(response.toString());
});


// ── POST /worker/process-followup — After single-turn, handle follow-up ──

router.post('/process-followup', (req, res) => {
  const callSid = req.body.CallSid;
  const digits = req.body.Digits || '';
  const state = getCallState(callSid);
  const language = state?.language || 'hi-IN';

  const response = new VoiceResponse();

  if (digits === '0') {
    response.redirect('/worker');
  } else {
    response.redirect('/worker');
  }

  res.type('text/xml');
  res.send(response.toString());
});


// ── Flow completion handler ──────────────────────────────────────────

async function handleFlowComplete(flow, phone, collected, callSid, state, language, response, workerProfile) {
  logCall(callSid, `worker_${flow}_complete`, collected);

  if (flow === 'onboarding') {
    const result = await workerService.registerWorker({
      name: collected.name,
      phone,
      city: collected.city,
      workType: collected.workType,
      age: collected.age,
      aadhaarLast4: collected.aadhaarLast4
    });

    if (result.created) {
      const msg = language === 'hi-IN'
        ? `Bahut badhiya! Aapka registration ho gaya hai. Aapka Worker ID hai ${result.worker.workerId}. Yeh ID yaad rakhiyega. SMS bhi aa jayega.`
        : `Great! Your registration is complete. Your Worker ID is ${result.worker.workerId}. Please remember this ID. An SMS will be sent.`;
      response.say({ voice: 'Polly.Aditi', language }, sanitizeForTwiML(msg, language));
      addToTranscript(callSid, 'bot', msg);
    } else {
      const msg = language === 'hi-IN'
        ? `Aapka pehle se registration hai. Worker ID: ${result.worker.workerId}.`
        : `You are already registered. Worker ID: ${result.worker.workerId}.`;
      response.say({ voice: 'Polly.Aditi', language }, msg);
    }

    updateCallState(callSid, { workerProfile: result.worker, workerFlow: null, workerStep: 0, workerCollected: {} });
    response.redirect('/worker');

  } else if (flow === 'daily_log') {
    const hours = Number(collected.hours) || 8;
    const rate = Number(collected.dailyRate) || 100;
    const result = workerService.logWork(phone, hours, rate);

    if (result) {
      const earned = result.todayEarning;
      const summary = workerService.getMonthlySummary(phone);
      const msg = language === 'hi-IN'
        ? `Aaj ka ${hours} ghante ka kaam, ${earned} rupaye, record ho gaya. Is mahine ka total: ${summary ? summary.totalEarnings : earned} rupaye, ${summary ? summary.totalDaysWorked : 1} din.`
        : `Today's ${hours} hours of work, Rs ${earned}, has been recorded. This month's total: Rs ${summary ? summary.totalEarnings : earned}, ${summary ? summary.totalDaysWorked : 1} days.`;
      response.say({ voice: 'Polly.Aditi', language }, sanitizeForTwiML(msg, language));
      addToTranscript(callSid, 'bot', msg);

      // Send SMS confirmation
      sendSMS(phone, workerService.formatWorkLogSMS(result.entry, result.worker));
    } else {
      const msg = language === 'hi-IN'
        ? 'Maaf kijiye, kaam darj nahi ho paya. Kripya pehle registration karein.'
        : 'Sorry, could not log work. Please register first.';
      response.say({ voice: 'Polly.Aditi', language }, msg);
    }

    updateCallState(callSid, { workerFlow: null, workerStep: 0, workerCollected: {} });
    response.redirect('/worker');

  } else if (flow === 'dispute') {
    const unpaidDays = Number(collected.unpaidDays) || 1;
    const result = workerService.createDispute(phone, unpaidDays);

    if (result) {
      const d = result.dispute;
      const w = result.worker;
      const msg = language === 'hi-IN'
        ? `Aapki shikayat darj ho gayi hai. Complaint ID: ${d.disputeId}. ${unpaidDays} dino ka baaki paisa: ${d.totalDues} rupaye. SMS bhej raha hoon.`
        : `Your complaint has been filed. Complaint ID: ${d.disputeId}. Total dues for ${unpaidDays} days: Rs ${d.totalDues}. Sending SMS.`;
      response.say({ voice: 'Polly.Aditi', language }, sanitizeForTwiML(msg, language));
      addToTranscript(callSid, 'bot', msg);

      // Send SMS with complaint
      sendSMS(phone,
        `Wage Dispute Complaint\nComplaint ID: ${d.disputeId}\nWorker: ${w.name} (${w.workerId})\nUnpaid Days: ${unpaidDays}\nTotal Dues: Rs. ${d.totalDues}\nStatus: Filed`);
    } else {
      const msg = language === 'hi-IN'
        ? 'Maaf kijiye, complaint darj nahi ho payi. Kripya pehle registration karein.'
        : 'Sorry, could not file complaint. Please register first.';
      response.say({ voice: 'Polly.Aditi', language }, msg);
    }

    updateCallState(callSid, { workerFlow: null, workerStep: 0, workerCollected: {} });
    response.redirect('/worker');
  }
}

module.exports = router;
