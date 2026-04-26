/**
 * Supervisor IVR Routes
 * Parity with WhatsApp: Register toli, Rate toli
 * Same flow as message.js but via voice
 */

const express = require('express');
const twilio = require('twilio');
const VoiceResponse = twilio.twiml.VoiceResponse;

const {
  extractToliRegistration,
  extractToliRating,
  detectSupervisorIntent
} = require('../services/workerGroqService');

const {
  initCallState,
  updateCallState,
  getCallState,
  addToTranscript
} = require('../services/conversationState');

const {
  registerToli,
  applyToliRating,
  findWorkersByToli,
  lookupByCode
} = require('../services/workerService');

const blockchain = require('../services/blockchainService');
const { logCall, logError } = require('../utils/logger');
const { sanitizeForTwiML } = require('../utils/twimlHelpers');

const router = express.Router();
router.use(express.urlencoded({ extended: true }));

function say(response, text) {
  response.say({ voice: 'Polly.Aditi', language: 'hi-IN' }, sanitizeForTwiML(text, 'hi-IN'));
}

function gather(response, action, timeout = 10) {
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
// POST / — Supervisor IVR main menu
// =====================================================================

router.post('/', (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;

  initCallState(callSid, {
    callerNumber: from,
    supervisorFlow: 'menu'
  });

  logCall(callSid, 'supervisor_ivr_started', { from });

  const response = new VoiceResponse();
  say(response, 'Namaste! Swaraj Supervisor Helpline mein aapka swagat hai.');
  say(response, 'Ek dabayein naya gang register karne ke liye. Do dabayein aaj ka rating darj karne ke liye. Teen dabayein worker code verify karne ke liye.');

  const g = gather(response, '/voice/supervisor/intent');
  g.say({ voice: 'Polly.Aditi', language: 'hi-IN' }, sanitizeForTwiML('Ek naya gang. Do rating. Teen code verify.', 'hi-IN'));

  say(response, 'Kripya ek ya do dabayein.');
  response.redirect('/voice/supervisor');

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// POST /intent — Route to register or rating
// =====================================================================

router.post('/intent', (req, res) => {
  const callSid = req.body.CallSid;
  const digits = req.body.Digits || '';
  const speech = (req.body.SpeechResult || '').toLowerCase();
  const from = req.body.From;

  logCall(callSid, 'supervisor_intent', { digits, speech });

  const response = new VoiceResponse();

  if (digits === '1' || /register|naya gang|nayi toli|gang|toli/.test(speech)) {
    updateCallState(callSid, { supervisorFlow: 'register_speak' });
    say(response, 'Naya gang register karte hain. Kripya saaf aawaz mein boliye — workers ke naam aur phone number. Jaise: Raju nau sau saat sau chhe paanch char teen do ek sau.');
    const g = gather(response, '/voice/supervisor/register-capture', 15);
    g.say({ voice: 'Polly.Aditi', language: 'hi-IN' }, sanitizeForTwiML('Workers ke naam aur number boliye.', 'hi-IN'));
    say(response, 'Kripya apna message boliye.');
    response.redirect('/voice/supervisor/intent');
    res.type('text/xml').send(response.toString());
    return;
  }

  if (digits === '3' || /code|verify|worker code|aath char/.test(speech)) {
    updateCallState(callSid, { supervisorFlow: 'code_speak' });
    say(response, 'Worker verification code boliye. Aath character ka code — jaise A B 3 X 9 K 2 M.');
    const g = gather(response, '/voice/supervisor/code-capture', 10);
    g.say({ voice: 'Polly.Aditi', language: 'hi-IN' }, sanitizeForTwiML('Code boliye ya dabayein.', 'hi-IN'));
    say(response, 'Kripya code boliye.');
    response.redirect('/voice/supervisor/intent');
    res.type('text/xml').send(response.toString());
    return;
  }

  if (digits === '2' || /rating|rate|score|aaj ka|kaam kiya|toli.*score/.test(speech)) {
    updateCallState(callSid, { supervisorFlow: 'rating_speak' });
    say(response, 'Aaj ka rating darj karte hain. Kripya boliye — kaunse toli ka rating, skill, aur skill safety score. Jaise: Foundation gang ne concrete pouring mein skill ninety safety ninety five.');
    const g = gather(response, '/voice/supervisor/rating-capture', 15);
    g.say({ voice: 'Polly.Aditi', language: 'hi-IN' }, sanitizeForTwiML('Toli ka naam aur score boliye.', 'hi-IN'));
    say(response, 'Kripya apna message boliye.');
    response.redirect('/voice/supervisor/intent');
    res.type('text/xml').send(response.toString());
    return;
  }

  say(response, 'Maaf kijiye, samajh nahi aaya. Ek naya gang, do rating, teen code verify.');
  response.redirect('/voice/supervisor');

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// POST /register-capture — Process registration speech
// =====================================================================

router.post('/register-capture', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const speech = req.body.SpeechResult || req.body.Digits || '';

  logCall(callSid, 'supervisor_register_speech', { speech: speech.slice(0, 100) });

  const response = new VoiceResponse();

  if (!speech || speech.trim().length < 10) {
    say(response, 'Aawaz samajh nahi aayi. Kripya dobara boliye — workers ke naam aur phone number.');
    gather(response, '/voice/supervisor/register-capture', 15);
    response.redirect('/voice/supervisor');
    res.type('text/xml').send(response.toString());
    return;
  }

  const payload = await extractToliRegistration(speech);
  if (!payload || !payload.workers || payload.workers.length === 0) {
    say(response, 'Workers ke naam aur number samajh nahi aaye. Kripya saaf aawaz mein dobara boliye.');
    gather(response, '/voice/supervisor/register-capture', 15);
    response.redirect('/voice/supervisor');
    res.type('text/xml').send(response.toString());
    return;
  }

  const toliName = payload.toliName || 'Naya Toli';
  const count = payload.workers.filter(w => w.phone && w.phone.length >= 10).length;

  updateCallState(callSid, {
    supervisorFlow: 'register_confirm',
    pendingRegistration: payload
  });

  say(response, `${toliName} mein ${count} workers mile. In sab ko register karna hai? Haan bolne ke liye ek, nahi ke liye do dabayein.`);
  const g = gather(response, '/voice/supervisor/register-confirm');
  g.say({ voice: 'Polly.Aditi', language: 'hi-IN' }, sanitizeForTwiML('Ek dabayein confirm karne ke liye.', 'hi-IN'));
  say(response, 'Kripya ek ya do dabayein.');
  response.redirect('/voice/supervisor/register-capture');

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// POST /register-confirm — Confirm and persist
// =====================================================================

router.post('/register-confirm', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const digits = req.body.Digits || '';
  const speech = (req.body.SpeechResult || '').toLowerCase();

  const state = getCallState(callSid);
  const payload = state?.pendingRegistration;

  const response = new VoiceResponse();

  const confirmed = digits === '1' || /haan|yes|sahi|theek|confirm/.test(speech);

  if (confirmed && payload) {
    const toliName = payload.toliName || 'Naya Toli';
    const { registered } = await registerToli(from, toliName, payload.workers, payload.siteLocation);
    say(response, `Dhanyawad! ${registered} workers register ho gaye. Aaj shaam ko unki rating boliye. Alvida!`);
    response.hangup();
    logCall(callSid, 'supervisor_toli_registered', { count: registered });
  } else {
    say(response, 'Registration cancel kar diya. Kripya dobara try karein.');
    response.redirect('/voice/supervisor');
  }

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// POST /rating-capture — Process rating speech
// =====================================================================

router.post('/rating-capture', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const speech = req.body.SpeechResult || req.body.Digits || '';

  logCall(callSid, 'supervisor_rating_speech', { speech: speech.slice(0, 100) });

  const response = new VoiceResponse();

  if (!speech || speech.trim().length < 5) {
    say(response, 'Aawaz samajh nahi aayi. Kripya dobara boliye — toli ka naam, skill, aur score.');
    gather(response, '/voice/supervisor/rating-capture', 15);
    response.redirect('/voice/supervisor');
    res.type('text/xml').send(response.toString());
    return;
  }

  const payload = await extractToliRating(speech);

  if (!payload) {
    say(response, 'Rating samajh nahi aayi. Kripya dobara boliye.');
    gather(response, '/voice/supervisor/rating-capture', 15);
    response.redirect('/voice/supervisor');
    res.type('text/xml').send(response.toString());
    return;
  }

  if (payload.clarificationNeeded) {
    say(response, payload.clarificationNeeded);
    gather(response, '/voice/supervisor/rating-capture', 15);
    response.redirect('/voice/supervisor');
    res.type('text/xml').send(response.toString());
    return;
  }

  const safeScore = payload.safetyScore != null ? payload.safetyScore : 'Not Rated';
  updateCallState(callSid, {
    supervisorFlow: 'rating_confirm',
    pendingRating: payload
  });

  say(response, `Toli ${payload.toliName}. Skill ${payload.skillTag || 'General'}. Skill score ${payload.skillScore}. Safety ${safeScore}. Sahi hai? Haan bolne ke liye ek dabayein.`);
  const g = gather(response, '/voice/supervisor/rating-confirm');
  g.say({ voice: 'Polly.Aditi', language: 'hi-IN' }, sanitizeForTwiML('Ek dabayein confirm karne ke liye.', 'hi-IN'));
  say(response, 'Kripya ek dabayein.');
  response.redirect('/voice/supervisor/rating-capture');

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// POST /rating-confirm — Confirm and persist
// =====================================================================

router.post('/rating-confirm', async (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;
  const digits = req.body.Digits || '';
  const speech = (req.body.SpeechResult || '').toLowerCase();

  const state = getCallState(callSid);
  const payload = state?.pendingRating;

  const response = new VoiceResponse();

  const confirmed = digits === '1' || /haan|yes|sahi|theek|confirm/.test(speech);

  if (confirmed && payload) {
    await applyToliRating(payload, from);

    const workers = await findWorkersByToli(payload.toliName, from);
    const baseUrl = process.env.NGROK_URL || process.env.BASE_URL || 'https://swaraj.id';
    for (const w of workers) {
      const profile = await blockchain.getOnChainProfile(w.phone);
      const score = profile ? profile.swarajScore : 500;
      const msg = `${w.name} Ji, aaj ka kaam record hua. Skill: ${payload.skillScore}. Swaraj Score: ${score}. Proof link: ${baseUrl}/verify/${w.walletAddress}`;
      try {
        const accountSid = process.env.TWILIO_ACCOUNT_SID;
        const authToken = process.env.TWILIO_AUTH_TOKEN;
        const fromNum = process.env.TWILIO_WHATSAPP_NUMBER || process.env.TWILIO_PHONE_NUMBER;
        if (accountSid && authToken && fromNum) {
          const client = twilio(accountSid, authToken);
          const to = w.phone.startsWith('+') ? w.phone : '+91' + w.phone.replace(/\D/g, '').slice(-10);
          await client.messages.create({
            body: msg,
            from: fromNum.startsWith('whatsapp') ? fromNum : 'whatsapp:' + fromNum,
            to: 'whatsapp:' + to
          });
        }
      } catch (e) {
        console.error('[Supervisor IVR] Push error:', e.message);
      }
    }

    say(response, 'Rating darj ho gayi! Swaraj Score update ho gaya. Dhanyawad!');
    response.hangup();
    logCall(callSid, 'supervisor_rating_confirmed', { toliName: payload.toliName });
  } else {
    say(response, 'Rating cancel kar diya. Kripya dobara try karein.');
    response.redirect('/voice/supervisor');
  }

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// POST /code-capture — Verify 8-char code (contractor lookup)
// =====================================================================

router.post('/code-capture', async (req, res) => {
  const callSid = req.body.CallSid;
  const digits = req.body.Digits || '';
  const speech = (req.body.SpeechResult || '').replace(/\s/g, '').toUpperCase();

  const code = digits || speech;

  logCall(callSid, 'supervisor_code_lookup', { codeLength: code.length });

  const response = new VoiceResponse();

  if (!code || code.length !== 8) {
    say(response, 'Code sahi nahi hai. Aath character ka code chahiye. Kripya dobara try karein.');
    response.redirect('/voice/supervisor');
    res.type('text/xml').send(response.toString());
    return;
  }

  const lookup = await lookupByCode(code);
  if (!lookup) {
    say(response, 'Code galat hai ya expire ho chuka hai. Kripya sahi code try karein.');
    response.redirect('/voice/supervisor');
    res.type('text/xml').send(response.toString());
    return;
  }

  updateCallState(callSid, {
    supervisorFlow: 'code_aadhaar',
    pendingVerification: lookup
  });

  say(response, `Worker mila: ${lookup.worker.name}. Kripya pehchaan confirm karne ke liye unka 12 digit Aadhaar number dabayein ya boliye.`);
  const g = gather(response, '/voice/supervisor/code-aadhaar', 15);
  g.say({ voice: 'Polly.Aditi', language: 'hi-IN' }, sanitizeForTwiML('Aadhaar number boliye.', 'hi-IN'));
  say(response, 'Kripya Aadhaar number darj karein.');
  response.redirect('/voice/supervisor/code-capture');

  res.type('text/xml').send(response.toString());
});

// =====================================================================
// POST /code-aadhaar — Confirm Aadhaar
// =====================================================================

router.post('/code-aadhaar', async (req, res) => {
  const callSid = req.body.CallSid;
  const digits = req.body.Digits || '';
  const speech = (req.body.SpeechResult || '').replace(/\s/g, '');

  const aadhaar = digits || speech;
  const response = new VoiceResponse();

  if (!aadhaar || aadhaar.length !== 12 || !/^\d{12}$/.test(aadhaar)) {
    say(response, 'Aadhaar number sahi nahi hai. Baarah digit ka number chahiye. Kripya dobara try karein.');
    const g = gather(response, '/voice/supervisor/code-aadhaar', 15);
    response.redirect('/voice/supervisor');
    res.type('text/xml').send(response.toString());
    return;
  }

  const state = getCallState(callSid);
  const lookup = state?.pendingVerification;

  if (lookup) {
    const { worker, topSkill, avgSkillScore, jobsCompleted } = lookup;
    const last4 = aadhaar.slice(-4);

    if (!worker.aadhaarLast4) {
      await require('../models/Worker').findOneAndUpdate({ workerId: worker.workerId }, { aadhaarLast4: last4 });
    }

    const wageTier = avgSkillScore >= 70 ? 'Skilled' : avgSkillScore >= 50 ? 'Semi-Skilled' : 'Entry';
    say(response, `Aadhaar Verify ho gaya! Worker: ${worker.name}. Top Skill: ${topSkill}. Average Score: ${avgSkillScore}. Jobs: ${jobsCompleted}. Recommended: ${wageTier}.`);
    say(response, 'Dhanyawad!');
    response.hangup();
  } else {
    say(response, 'Verification fail ho gaya. Kripya shuru se try karein.');
    response.redirect('/voice/supervisor');
  }

  res.type('text/xml').send(response.toString());
});

module.exports = router;
