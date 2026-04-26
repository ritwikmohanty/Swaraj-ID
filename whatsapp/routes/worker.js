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
  clearCallState
} = require('../services/conversationState');

const { logCall, logTranscript, logError } = require('../utils/logger');
const { sanitizeForTwiML } = require('../utils/twimlHelpers');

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

router.post('/', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;

  initCallState(callSid, { callerNumber: from, workerFlow: 'menu' });
  logCall(callSid, 'worker_call_started', { from });

  const response = new VoiceResponse();
  const worker = await findWorkerByPhone(from);

  if (worker) {
    say(response, `Namaste ${worker.name}! Mazdoor Sahayata Helpline mein aapka swagat hai. Aapka Worker ID hai ${worker.workerId}.`);
  } else {
    say(response, 'Namaste! Mazdoor Sahayata Helpline mein aapka swagat hai.');
  }

  const menuText = 'Ek dabayein naya registration ke liye. ' +
    'Do dabayein aaj ka kaam darj karne ke liye. ' +
    'Teen dabayein agar paisa nahi mila. ' +
    'Char dabayein mahine ka hisaab sunne ke liye. ' +
    'Paanch dabayein yojana ki jaankari ke liye.';

  const g = gather(response, '/worker/menu-select');
  g.say({ voice: 'Polly.Aditi', language: 'hi-IN' }, sanitizeForTwiML(menuText, 'hi-IN'));
  addToTranscript(callSid, 'bot', menuText);

  // No input fallback
  say(response, 'Kripya ek se paanch tak koi number dabayein.');
  response.redirect('/worker');

  res.type('text/xml').send(response.toString());
});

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
  const { workerId, isNew, worker } = await registerWorker(from, name, city, workType);

  logCall(callSid, 'worker_registered', { workerId, isNew, name, city, workType });

  const response = new VoiceResponse();

  if (isNew) {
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
router.post('/log-start', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const worker = await findWorkerByPhone(from);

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

  const result = await logWork(from, hours, rate);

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
router.post('/dispute-start', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const worker = await findWorkerByPhone(from);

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

  const result = await createDispute(from, days);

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

router.post('/summary', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const worker = await findWorkerByPhone(from);

  const response = new VoiceResponse();

  if (!worker) {
    say(response, 'Aapka registration nahi mila. Pehle registration karna hoga.');
    response.redirect('/worker/register-name');
    res.type('text/xml').send(response.toString());
    return;
  }

  const summary = await getMonthlySummary(from);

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

router.post('/entitlements', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const worker = await findWorkerByPhone(from);

  const response = new VoiceResponse();

  if (!worker) {
    say(response, 'Aapka registration nahi mila. Pehle registration karna hoga.');
    response.redirect('/worker/register-name');
    res.type('text/xml').send(response.toString());
    return;
  }

  const result = await checkEntitlements(from);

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

module.exports = router;
