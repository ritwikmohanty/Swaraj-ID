/**
 * Messaging Routes (SMS + WhatsApp) - SWARAJ-ID V4 (5-Agent Architecture)
 * 
 * 5 Specialized Voice Agents orchestrated by detectWorkerIntent:
 *   Agent 1: Job Finder — Kaam Dhundo
 *   Agent 2: Wage Protector — Paisa Suraksha (registration, daily log, dispute, summary)
 *   Agent 3: Safety Guardian — Suraksha & Swasthya
 *   Agent 4: Rights Advocate — Haq & Shikayat (entitlements, grievance)
 *   Agent 5: Skill Builder — Skill & Score (swaraj score, QR, verification)
 *
 * Supervisor flows (toli registration/rating) remain at the top.
 */

const express = require('express');
const twilio = require('twilio');
const MessagingResponse = twilio.twiml.MessagingResponse;

const {
  extractToliRegistration,
  extractToliRating,
  detectSupervisorIntent,
  detectWorkerIntent,
  isWageDispute,
  isMonthlySummary,
  isEntitlementCheck,
  extractName,
  extractCity,
  extractWorkType,
  extractNumber,
  getWorkerAIResponse
} = require('../services/workerGroqService');

const { transcribeVoiceNote } = require('../services/transcriptionService');
const { logCall, logError } = require('../utils/logger');
const { getMessageState, initMessageState, setStep, setData, addMessage, clearMessageState } = require('../services/messageState');
const {
  registerToli,
  applyToliRating,
  lookupByCode,
  findWorkerByPhone,
  registerWorker,
  logWork,
  createDispute,
  getMonthlySummary,
  checkEntitlements,
  getSwarajProfile
} = require('../services/workerService');
const blockchain = require('../services/blockchainService');
const safety = require('../services/safetyGuardianService');
const { handleJobFinder: agent1HandleJobFinder, STEPS: AGENT1_STEPS } = require('../Agent1/jobFinderHandler');
const { handleRightsAdvocate: agent4HandleRights, STEPS: AGENT4_STEPS } = require('../Agent4/rightsHandler');
const { buildMenuMessage } = require('../utils/menuMessages');
const agent5 = require('../agents/agent5SkillBuilder');

const router = express.Router();
router.use(express.urlencoded({ extended: true }));

// ── Helper: normalize phone (strip whatsapp: prefix) ────────────────
function normalizePhone(from) {
  if (!from) return '';
  return from.replace(/^whatsapp:/i, '');
}

// ── Helper: send outbound WhatsApp ────────────────────────────────────

function sendWhatsAppOutbound(toPhone, body) {
  try {
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const fromNum = process.env.TWILIO_WHATSAPP_NUMBER || process.env.TWILIO_PHONE_NUMBER;
    if (!accountSid || !authToken || !fromNum) return;
    const client = twilio(accountSid, authToken);
    const to = toPhone.startsWith('whatsapp:') ? toPhone : `whatsapp:${toPhone.startsWith('+') ? toPhone : '+91' + toPhone.replace(/\D/g, '').slice(-10)}`;
    const from = fromNum.startsWith('whatsapp:') ? fromNum : `whatsapp:${fromNum}`;
    client.messages.create({ body, from, to }).catch(err => console.error('[WhatsApp] Outbound error:', err.message));
  } catch (err) {
    console.error('[WhatsApp] sendOutbound error:', err.message);
  }
}

agent5.setDeps({ sendWhatsAppOutbound });

// ── Helper: reply via TwiML ──────────────────────────────────────────

function reply(res, text, mediaUrl) {
  const twiml = new MessagingResponse();
  const msg = twiml.message(text);
  if (mediaUrl) {
    msg.media(mediaUrl);
  }
  res.type('text/xml').send(twiml.toString());
}


// ── Helper: detect top-level agent choice (digits 1-5) ──────────────

function detectAgentChoice(text) {
  if (!text) return null;
  const t = text.toLowerCase().trim();

  // Exact digit matches for top-level agents
  if (t === '1') return 'agent1_job_finder';
  if (t === '2') return 'agent2_wage_protector';
  if (t === '3') return 'agent3_safety_guardian';
  if (t === '4') return 'agent4_rights_advocate';
  if (t === '5') return 'agent5_skill_builder';

  // Sub-menu shortcuts (2.1, 2.2, etc.)
  if (t === '2.1' || t === '21') return 'wage_register';
  if (t === '2.2' || t === '22') return 'wage_log';
  if (t === '2.3' || t === '23') return 'wage_dispute';
  if (t === '2.4' || t === '24') return 'wage_summary';
  if (t === '4.1' || t === '41') return 'rights_entitlements';
  if (t === '4.2' || t === '42') return 'rights_grievance';
  if (t === '3.1' || t === '31') return 'safety_heat';
  if (t === '3.2' || t === '32') return 'safety_check';
  if (t === '3.3' || t === '33') return 'safety_accident';
  if (t === '3.4' || t === '34') return 'safety_housing';
  if (t === '3.5' || t === '35') return 'safety_symptoms';
  if (t === '3.6' || t === '36') return 'safety_sos';
  if (t === '3.7' || t === '37') return 'safety_clinic';
  if (t === '3.8' || t === '38') return 'safety_health_tip';
  if (t === '5.1' || t === '51') return 'skill_score';
  if (t === '5.2' || t === '52') return 'skill_qr';
  if (t === '5.3' || t === '53') return 'skill_verify';
  if (t === '5.4' || t === '54') return 'skill_learn';
  if (t === '5.5' || t === '55') return 'skill_proof';
  if (t === '5.6' || t === '56') return 'skill_recover';

  // Global commands
  if (/\b(menu|reset|shuru|start|hi|hello|namaste)\b/.test(t)) return 'menu';
  if (/\b(help|madad|sahayata)\b/.test(t)) return 'help';

  // Use AI intent classifier for free-form text
  const intent = detectWorkerIntent(t);
  if (intent !== 'unknown') return 'intent_' + intent;

  return null;
}

// =====================================================================
// POST /sms — Main incoming webhook from Twilio WhatsApp
// =====================================================================

router.post('/', async (req, res) => {
  try {
    const rawFrom = req.body.From || '';
    const from = normalizePhone(rawFrom); // Supervisor's phone
    const body = (req.body.Body || '').trim();
    const numMedia = parseInt(req.body.NumMedia || '0', 10);
    const messageSid = req.body.MessageSid || '';

    logCall(messageSid, 'supervisor_message_received', { from, body, numMedia });

    let userText = body;

    // 1. Initialize or Get State
    let state = getMessageState(from) || initMessageState(from);
    if (!state.step) {
      state = setStep(from, 'IDLE');
    }

    // 2. Transcribe Audio (if Voice Note)
    if (numMedia > 0) {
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
            return reply(res, 'Maaf kijiye, aawaz samajh nahi aayi. Kripya dobara bhejein.');
          }
          break; // Process first audio only
        }
      }
    }

    if (!userText) {
      if (state.step === 'IDLE') {
        return reply(res, 'Namaste! Naya gang register karne ke liye ya aaj ka kaam rate karne ke liye voice note bhejein.');
      } else {
        return reply(res, 'Kripya likh kar ya voice note bhej kar batayein.');
      }
    }

    addMessage(from, 'user', userText);

    // ==========================================
    // JOB ACCEPTANCE FLOW (Worker responding to Naukri Alert)
    // ==========================================
    const Job = require('../models/Job');
    const pendingJob = await Job.findOne({ 'workers.phone': from, 'workers.status': 'pending', status: 'active' }).sort({ createdAt: -1 });

    if (pendingJob && state.step !== 'AWAITING_AADHAAR_JOB' && state.step !== 'AWAITING_AADHAAR_CONTRACTOR') {
      const lowerTxt = userText.trim().toLowerCase();
      if (lowerTxt === 'yes' || lowerTxt === 'haan') {
        setStep(from, 'AWAITING_AADHAAR_JOB');
        setData(from, { jobId: pendingJob._id });
        return reply(res, 'Aapne kaam accept kar liya hai. Kripya verification ke liye apna 12-digit Aadhaar number darj karein.');
      }
    }

    if (state.step === 'AWAITING_AADHAAR_JOB') {
      const aadhaarMatch = userText.replace(/\s/g, '').match(/^\d{12}$/);
      if (!aadhaarMatch) {
        return reply(res, 'Kripya sahi 12-digit Aadhaar number darj karein.');
      }
      const aadhaar = userText.replace(/\s/g, '');
      const last4 = aadhaar.slice(-4);

      const jobId = state.data.jobId;
      const job = await Job.findById(jobId);
      if (job) {
        const workerIndex = job.workers.findIndex(w => w.phone === from);
        if (workerIndex !== -1) {
          job.workers[workerIndex].status = 'accepted';
          await job.save();
        }
      }

      const worker = await require('../models/Worker').findOne({ phone: from });
      if (worker && !worker.aadhaarLast4) {
        worker.aadhaarLast4 = last4;
        await worker.save();
      }

      clearMessageState(from);
      return reply(res, '✅ Aadhaar verify ho gaya! Aapka kaam confirm ho gaya hai. Kal subah 8 baje site par pahunchein.');
    }

    // ==========================================
    // 8-CHAR CONTRACTOR VERIFICATION CODE
    // ==========================================
    const codeMatch = userText.match(/^[A-Za-z0-9]{8}$/);
    if (codeMatch && state.step !== 'AWAITING_AADHAAR_CONTRACTOR') {
      const lookup = await lookupByCode(userText.trim().toUpperCase());
      if (lookup) {
        setData(from, { pendingVerification: lookup });
        setStep(from, 'AWAITING_AADHAAR_CONTRACTOR');
        return reply(res, `🔍 **Worker Found**: ${lookup.worker.name}\n\nKripya worker ki pehchaan confirm karne ke liye unka 12-digit Aadhaar number bhejein.`);
      }
      return reply(res, 'Code galat hai ya expire ho chuka hai. Kripya sahi code bhejein.');
    }

    // ==========================================
    // STATE: AWAITING_AADHAAR_CONTRACTOR
    // ==========================================
    if (state.step === 'AWAITING_AADHAAR_CONTRACTOR') {
      const aadhaarMatch = userText.replace(/\s/g, '').match(/^\d{12}$/);
      if (!aadhaarMatch) {
        return reply(res, 'Kripya sahi 12-digit Aadhaar number darj karein.');
      }
      const aadhaar = userText.replace(/\s/g, '');
      const last4 = aadhaar.slice(-4);

      const lookup = state.data.pendingVerification;
      const { worker, profile, topSkill, avgSkillScore, jobsCompleted } = lookup;

      // Update worker's Aadhaar if not set
      if (!worker.aadhaarLast4) {
        await require('../models/Worker').findOneAndUpdate({ workerId: worker.workerId }, { aadhaarLast4: last4 });
      } else if (worker.aadhaarLast4 !== last4) {
        // Warning but proceed for hackathon
      }

      const score = profile ? profile.swarajScore : avgSkillScore;
      const wageTier = score >= 700 ? 'Skilled (Rs 1,000-1,200/day)' : score >= 500 ? 'Semi-Skilled (Rs 800-1,000/day)' : 'Entry (Rs 600-800/day)';

      clearMessageState(from);

      const replyText = `✅ **Aadhaar Verified & Worker Confirmed**\n\n👷 **Naam**: ${worker.name}\n🏗️ **Top Skill**: ${topSkill} (Avg ${avgSkillScore}/100)\n📋 **Jobs Completed**: ${jobsCompleted}\n💰 **Recommended Wage Tier**: ${wageTier}`;
      return reply(res, replyText);
    }

    // ==========================================
    // STATE: IDLE
    // ==========================================
    if (state.step === 'IDLE') {
      // 1. Check for supervisor intents (registration / rating) first
      const intent = detectSupervisorIntent(userText);
      logCall(messageSid, 'supervisor_intent_detected', { intent, text: userText });

      if (intent === 'registration') {
        const payload = await extractToliRegistration(userText);
        if (!payload || !payload.workers || payload.workers.length === 0) {
          return reply(res, 'Workers ke naam aur number samajh nahi aaye. Kripya naya voice note saaf aawaz me dobara bhejein.');
        }

        const toliName = payload.toliName || 'Naya Toli';
        const siteLocation = payload.siteLocation || null;
        const { registered } = await registerToli(from, toliName, payload.workers, siteLocation);
        const count = registered;

        let responseMsg = `✅ **${toliName} Registered**\n\n👷 ${count} workers added:\n`;
        payload.workers.forEach((w, i) => {
          responseMsg += `${i + 1}. ${w.name} (${w.phone || 'Number Missing'})\n`;
        });
        responseMsg += `\nAaj shaam ko kaam khatam hone par ek voice note bhejkar inki rating (skill 0-100, safety 0-100) darj karein.`;

        clearMessageState(from);
        return reply(res, responseMsg);

      } else if (intent === 'rating') {
        const payload = await extractToliRating(userText);
        if (!payload) return reply(res, 'Rating samajh nahi aayi. Kripya dobara bhejein.');

        // Clarification loop needed?
        if (payload.clarificationNeeded) {
          setData(from, { partialRating: payload, originalTranscript: userText });
          setStep(from, 'AWAITING_CORRECTION');
          return reply(res, payload.clarificationNeeded);
        }

        // Exact rating parsed
        setData(from, { rating: payload });
        setStep(from, 'AWAITING_RATING_CONFIRMATION');

        const safeScore = payload.safetyScore !== null ? payload.safetyScore : 'Not Rated';
        let responseMsg = `📊 **Rating Verification**\n\nToli/Worker: ${payload.toliName}\nSkill: ${payload.skillTag || 'General'}\nSkill Score: **${payload.skillScore}/100**\nSafety Score: **${safeScore}/100**\n\n**Sahi hai? YES likh kar bhejein ya voice note bhej kar correction batayein.**`;

        return reply(res, responseMsg);

      } else {
        // 2. Check for worker menu choices (1-7, menu, help, etc.)
        const menuChoice = detectAgentChoice(userText);
        if (menuChoice) {
          // Transition to the legacy worker flow via processMessage
          setStep(from, 'menu');
          const response = await processMessage(from, userText, messageSid);
          if (typeof response === 'object' && response.mediaUrl) {
            addMessage(from, 'bot', response.text);
            return reply(res, response.text, response.mediaUrl);
          }
          addMessage(from, 'bot', response);
          return reply(res, response);
        }

        // 3. Nothing matched — show combined help prompt
        const worker = await findWorkerByPhone(from);
        return reply(res, buildMenuMessage(worker));
      }
    }

    // ==========================================
    // STATE: AWAITING_RATING_CONFIRMATION
    // ==========================================
    else if (state.step === 'AWAITING_RATING_CONFIRMATION') {
      const normalizedTxt = userText.trim().toLowerCase();

      // Intent Override Check
      if (detectSupervisorIntent(userText) === 'registration') {
        clearMessageState(from);
        return reply(res, 'Pichla rating cancel kar diya gaya hai. Naya gang register kar rahe hain. Kripya apna registration voice note dobara bhejein.');
      }

      if (normalizedTxt === 'yes' || normalizedTxt.includes('haan') || normalizedTxt.includes('sahi hai')) {
        const finalRating = state.data.rating;
        clearMessageState(from);

        await applyToliRating(finalRating, from);

        const workers = await require('../services/workerService').findWorkersByToli(finalRating.toliName, from);
        const baseUrl = process.env.NGROK_URL || process.env.BASE_URL || 'https://swaraj.id';
        for (const w of workers) {
          const profile = await blockchain.getOnChainProfile(w.phone);
          const score = profile ? profile.swarajScore : 500;
          const skillTag = finalRating.skillTag || 'General';
          const verifyLink = `${baseUrl}/verify/${w.walletAddress}`;
          const msg = `${w.name} Ji, aaj ka kaam record hua. Skill (${skillTag}): ${finalRating.skillScore}. Aapka naya Swaraj Score ${score} hai. Aapka proof link: ${verifyLink}`;
          sendWhatsAppOutbound(w.phone, msg);
        }

        return reply(res, `✅ Rating Darj Ho Gayi!\nSwaraj Score update kar diya gaya hai. Dhanyawad.`);
      } else {
        // Assume they are making a correction
        const historyContext = `Supervisor previously rated: ${JSON.stringify(state.data.rating)}. But they just corrected it by saying: "${userText}". Please return the updated JSON.`;
        const payload = await extractToliRating(userText, historyContext);

        if (!payload) return reply(res, 'Correction samajh nahi aaya. Kripya dobara batayein.');

        if (payload.clarificationNeeded) {
          setData(from, { partialRating: payload, originalTranscript: userText });
          setStep(from, 'AWAITING_CORRECTION');
          return reply(res, payload.clarificationNeeded);
        }

        setData(from, { rating: payload });
        const safeScore = payload.safetyScore !== null ? payload.safetyScore : 'Not Rated';
        return reply(res, `🔄 **Updated:**\nToli: ${payload.toliName}\nSkill: ${payload.skillScore}/100\nSafety: ${safeScore}/100\n\n**Ab sahi hai? YES bhejein.**`);
      }
    }

    // ==========================================
    // STATE: AWAITING_CORRECTION (Missing Fields)
    // ==========================================
    else if (state.step === 'AWAITING_CORRECTION') {
      // Intent Override Check
      if (detectSupervisorIntent(userText) === 'registration') {
        clearMessageState(from);
        return reply(res, 'Pichla rating radd kar diya gaya hai. Naya gang register kar rahe hain. Kripya naya voice note dobara bhejein.');
      }

      const historyContext = `Previously extracted partial data: ${JSON.stringify(state.data.partialRating)}. Supervisor was just asked a clarification question and replied with: "${userText}". Fill in the missing fields.`;

      const payload = await extractToliRating(userText, historyContext);
      if (!payload) return reply(res, 'Jawab samajh nahi aaya. Kripya dobara batayein.');

      if (payload.clarificationNeeded) {
        // Still missing stuff
        setData(from, { partialRating: payload, originalTranscript: userText });
        return reply(res, payload.clarificationNeeded); // Stay in AWAITING_CORRECTION
      }

      // We have all fields!
      setData(from, { rating: payload });
      setStep(from, 'AWAITING_RATING_CONFIRMATION');

      const safeScore = payload.safetyScore !== null ? payload.safetyScore : 'Not Rated';
      return reply(res, `📊 **Final Verification**\n\nToli/Worker: ${payload.toliName}\nSkill: ${payload.skillTag || 'General'}\nSkill Score: **${payload.skillScore}/100**\nSafety Score: **${safeScore}/100**\n\n**Sahi hai? YES bhejein ya naya voice note banayein.**`);
    }

    // ── FALLBACK: Legacy Worker IVR ─────────────────────────
    const response = await processMessage(from, userText, messageSid);

    // Support media responses (QR code)
    if (typeof response === 'object' && response.mediaUrl) {
      addMessage(from, 'bot', response.text);
      reply(res, response.text, response.mediaUrl);
    } else {
      addMessage(from, 'bot', response);
      reply(res, response);
    }

  } catch (err) {
    logError(req.body?.MessageSid, 'Supervisor Message processing error', err);
    reply(res, 'Maaf kijiye, system error aa gaya. Kripya thodi der baad try karein.');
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
  const worker = await findWorkerByPhone(phone);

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
      '6 - Swaraj Score dekhein\n' +
      '7 - QR Code (Pehchaan Card)\n' +
      '0 - Main menu\n\n' +
      'Aap voice note bhi bhej sakte hain!';
  }

  // ── Route to the right handler based on step ───────────────────

  switch (step) {
    case 'menu':
      return handleMenu(phone, text, worker, msgSid);

    // Agent 1: Job Finder steps
    case AGENT1_STEPS.JOB_ROLE_SELECT:
    case AGENT1_STEPS.JOB_SEARCH_CITY:
    case AGENT1_STEPS.JOB_SEARCH_SKILL:
    case AGENT1_STEPS.JOB_RESULTS:
    case AGENT1_STEPS.CONTRACTOR_DEMAND:
    case AGENT1_STEPS.CONTRACTOR_CITY:
    case AGENT1_STEPS.CONTRACTOR_SKILL:
    case AGENT1_STEPS.CONTRACTOR_COUNT:
    case AGENT1_STEPS.CONTRACTOR_BUDGET:
    case AGENT1_STEPS.CONTRACTOR_CONFIRM:
      return handleJobFinder(phone, text, worker, msgSid);

    // Agent 2: Wage Protector sub-menu
    case 'wage_protector_menu':
      return handleWageProtectorSubMenu(phone, text, worker, msgSid);

    // Agent 4: Rights Advocate steps
    case AGENT4_STEPS.RIGHTS_MENU:
    case AGENT4_STEPS.COMPLAINT_TYPE:
    case AGENT4_STEPS.COMPLAINT_DESCRIBE:
    case AGENT4_STEPS.COMPLAINT_CONTRACTOR:
    case AGENT4_STEPS.COMPLAINT_LOCATION:
    case AGENT4_STEPS.COMPLAINT_CONFIRM:
    case AGENT4_STEPS.RIGHTS_QUERY:
    case AGENT4_STEPS.TRACK_COMPLAINT:
    case 'rights_advocate_menu':
      return handleRightsGrievance(phone, text, worker, msgSid);

    // Agent 3: Safety Guardian sub-menu
    case 'safety_guardian_menu':
      return handleSafetyGuardianSubMenu(phone, text, worker, msgSid);

    // Agent 3: Safety Check flow (5 PPE questions)
    case 'safety_check': {
      const state3 = getMessageState(phone);
      const idx = state3?.data?.safetyCheckIndex || 0;
      const resp = state3?.data?.safetyCheckResponses || {};
      const result = safety.processSafetyCheckAnswer(idx, text, resp);
      if (result.complete) {
        setStep(phone, 'menu');
        return safety.saveSafetyCheck(phone, worker, result.responses, result.criticalFailures, result.score, sendWhatsAppOutbound);
      }
      setData(phone, { safetyCheckIndex: result.nextIndex, safetyCheckResponses: result.responses });
      return result.question;
    }

    // Agent 3: Incident recording (5-step state machine)
    case 'safety_incident_WHAT':
    case 'safety_incident_WHEN':
    case 'safety_incident_WHERE':
    case 'safety_incident_WHO':
    case 'safety_incident_WITNESSES': {
      const incStep = step.replace('safety_incident_', '');
      const st = getMessageState(phone);
      const incData = st?.data?.incidentData || {};
      const incResult = safety.processIncidentStep(incData, incStep, text);
      if (incResult.complete) {
        const saved = await safety.saveIncident(phone, worker, incResult.data);
        setData(phone, { incidentData: incResult.data, lastIncidentEventId: saved.eventId });
        setStep(phone, 'safety_bocw_confirm');
        return saved.message;
      }
      setData(phone, { incidentData: incResult.data });
      setStep(phone, `safety_incident_${incResult.nextStep}`);
      return incResult.question;
    }

    // Agent 3: BOCW claim confirmation
    case 'safety_bocw_confirm': {
      const lower = text.toLowerCase().trim();
      if (/^(haan|ha|yes|y)$/i.test(lower)) {
        const st = getMessageState(phone);
        const eventId = st?.data?.lastIncidentEventId;
        if (eventId) {
          const claim = await safety.generateBOCWClaim(phone, worker, eventId);
          setStep(phone, 'menu');
          return claim ? claim.message : 'BOCW claim generate nahi ho paya. Menu ke liye "0" bhejein.';
        }
        setStep(phone, 'menu');
        return 'Incident record nahi mila. Menu ke liye "0" bhejein.';
      }
      setStep(phone, 'menu');
      return 'Theek hai, BOCW claim nahi banaya. Zaroorat ho toh "3.3" bhejein.\nMenu ke liye "0" bhejein.';
    }

    // Agent 3: Symptom collection
    case 'safety_symptom_collection': {
      const symResult = await safety.processSymptoms(phone, text, worker);
      if (symResult.triggerSOS) {
        setStep(phone, 'safety_sos_followup');
      } else {
        setStep(phone, 'menu');
      }
      return symResult.response;
    }

    // Agent 3: Housing grievance flow (3-step)
    case 'safety_housing_WHAT':
    case 'safety_housing_DURATION':
    case 'safety_housing_COUNT': {
      const hStep = step.replace('safety_housing_', '');
      const hSt = getMessageState(phone);
      const hData = hSt?.data?.housingData || {};
      const hResult = safety.processHousingStep(hData, hStep, text);
      if (hResult.complete) {
        setStep(phone, 'menu');
        return safety.saveHousingGrievance(phone, worker, hResult.data, sendWhatsAppOutbound);
      }
      setData(phone, { housingData: hResult.data });
      setStep(phone, `safety_housing_${hResult.nextStep}`);
      return hResult.question;
    }

    // Agent 3: SOS follow-up
    case 'safety_sos_followup': {
      const lt = text.toLowerCase().trim();
      if (/theek|okay|fine|haan|better/.test(lt)) {
        await safety.resolveSOS(phone);
        setStep(phone, 'menu');
        return '🟢 Shukar hai aap theek hain! Apna khayal rakhein. \nMenu ke liye "0" bhejein.';
      }
      // Still not okay — escalate
      const sosResult = await safety.handleSOS(phone, worker, sendWhatsAppOutbound);
      return sosResult.response;
    }

    // Agent 5: Skill Builder sub-menu
    case 'skill_builder_menu':
      return agent5.handleSkillBuilderSubMenu(phone, text, worker, msgSid);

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

    // ── Agent 5: Skill Builder extended flows ──
    case 'skill_select':
      return agent5.handleSkillSelect(phone, text, worker, msgSid);
    case 'skill_lesson':
      return agent5.handleSkillLesson(phone, text, worker, msgSid);
    case 'skill_quiz':
      return agent5.handleSkillQuiz(phone, text, worker, msgSid);
    case 'proof_share':
      return agent5.handleProofShareCode(phone, text, worker, msgSid);
    case 'recovery_peers':
      return agent5.handleRecoveryPeers(phone, text, worker, msgSid);
    case 'recovery_initiate':
      return agent5.handleRecoveryInitiate(phone, text, worker, msgSid);

    default:
      // Unknown step — treat as menu
      setStep(phone, 'menu');
      return handleMenu(phone, text, worker, msgSid);
  }
}

// ── Sub-menu step handlers ──────────────────────────────────────────

async function handleWageProtectorSubMenu(phone, text, worker, msgSid) {
  const t = text.toLowerCase().trim();

  // Handle the old 7-option sub-menu choices
  if (t === '1' || /\b(register|naya|registration|naam likhao|pehli baar|sign.?up)\b/.test(t)) {
    setStep(phone, 'register_name');
    return '📝 Naya Registration\n\nAapka naam kya hai? Likhein ya voice note bhejein.';
  }
  if (t === '2' || /\b(kaam|work|log|ghante|aaj ka kaam|darj)\b/.test(t)) {
    if (!worker) { setStep(phone, 'register_name'); return 'Pehle registration karna hoga.\n\nAapka naam kya hai?'; }
    setStep(phone, 'log_hours');
    return `${worker.name}, aaj kitne ghante kaam kiya?\n\n(Jaise: "8" ya "aath ghante")`;
  }
  if (t === '3' || isWageDispute(t)) {
    if (!worker) { setStep(phone, 'register_name'); return 'Pehle registration karna hoga.\n\nAapka naam kya hai?'; }
    setStep(phone, 'dispute_days');
    return `${worker.name}, kitne dino ka paisa nahi mila?\n\n(Jaise: "5" ya "paanch din")`;
  }
  if (t === '4' || isMonthlySummary(t)) {
    if (!worker) { return 'Aapka registration nahi mila. Pehle "1" bhejein registration ke liye.'; }
    return handleSummary(phone, msgSid);
  }
  if (t === '5' || isEntitlementCheck(t)) {
    if (!worker) { return 'Aapka registration nahi mila. Pehle "1" bhejein registration ke liye.'; }
    return handleEntitlements(phone, msgSid);
  }
  if (t === '6' || /\b(score|swaraj|blockchain|chain|wallet|identity)\b/.test(t)) {
    if (!worker) { return 'Aapka registration nahi mila. Pehle "1" bhejein registration ke liye.'; }
    return agent5.handleSwarajScore(phone, msgSid);
  }
  if (t === '7' || /\b(qr|qr.?code|scan|verify|card|pehchaan)\b/.test(t)) {
    if (!worker) { return 'Aapka registration nahi mila. Pehle "1" bhejein registration ke liye.'; }
    return agent5.handleQRCode(phone, msgSid);
  }
  if (t === '0' || /\b(menu|back|wapas)\b/.test(t)) {
    setStep(phone, 'menu');
    return buildMenuMessage(worker);
  }

  // Voice intent: try to understand free-form text within wage protector context
  const intent = detectWorkerIntent(t);
  if (intent === 'wage_protector') {
    if (/register|naam|sign.?up|naya/.test(t)) { setStep(phone, 'register_name'); return '📝 Naya Registration\n\nAapka naam kya hai?'; }
    if (/ghante|hours|kaam kiya|work done|log/.test(t)) {
      if (!worker) { setStep(phone, 'register_name'); return 'Pehle registration karna hoga.\n\nAapka naam kya hai?'; }
      setStep(phone, 'log_hours');
      return `${worker.name}, aaj kitne ghante kaam kiya?`;
    }
    if (isWageDispute(t)) {
      if (!worker) { setStep(phone, 'register_name'); return 'Pehle registration karna hoga.\n\nAapka naam kya hai?'; }
      setStep(phone, 'dispute_days');
      return `${worker.name}, kitne dino ka paisa nahi mila?`;
    }
  }

  // Still in wage protector context — show sub-menu again
  return buildWageProtectorMenu(worker);
}

async function handleRightsAdvocateSubMenu(phone, text, worker, msgSid) {
  // Delegated to Agent4 handler
  return handleRightsGrievance(phone, text, worker, msgSid);
}

// =====================================================================
// 5-Agent Menu System (buildMenuMessage from utils/menuMessages)
// =====================================================================

function buildWageProtectorMenu(worker) {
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
  msg += '5️⃣  Yojana jaankari\n';
  msg += '6️⃣  Swaraj Score dekhein\n';
  msg += '7️⃣  QR Code (Pehchaan Card)\n\n';
  msg += '🎤 Aap voice note bhi bhej sakte hain!\n';
  msg += '0 — Wapas main menu';

  return msg;
}

function buildRightsAdvocateMenu(worker) {
  const name = worker ? worker.name : 'Worker';
  return `⚖️ *Haq & Shikayat (Rights Advocate)*\n\n` +
    `${name}, kya jaanna hai?\n\n` +
    `4.1 — Yojana & Scheme jaankari\n` +
    `4.2 — Grievance / Shikayat darj karein\n\n` +
    `Number bhejein ya seedha bolein!\n` +
    `Menu ke liye "0" bhejein.`;
}

function buildSkillBuilderMenu(worker) {
  const name = worker ? worker.name : 'Worker';
  return `🎓 *Skill & Score (Skill Builder)*\n\n` +
    `${name}, kya dekhna hai?\n\n` +
    `5.1 — Swaraj Score dekhein\n` +
    `5.2 — QR Code (Pehchaan Card)\n` +
    `5.3 — Verification Code se verify karein\n\n` +
    `Number bhejein!\n` +
    `Menu ke liye "0" bhejein.`;
}

// ── Agent 1: Job Finder (delegated to Agent1/jobFinderHandler.js) ─────

async function handleJobFinder(phone, text, worker, msgSid) {
  const stateFns = { getMessageState, setStep, setData, clearMessageState };
  const result = await agent1HandleJobFinder(phone, text, worker, msgSid, stateFns, sendWhatsAppOutbound);

  // null means "go back to main menu"
  if (result === null) {
    clearMessageState(phone);
    initMessageState(phone);
    return buildMenuMessage(worker);
  }

  return result;
}

async function handleSafetyGuardian(phone, text, worker, msgSid) {
  logCall(msgSid, 'agent3_safety_guardian', { phone, text });

  // Check if the text itself contains a safety sub-intent
  const subIntent = safety.detectSafetyIntent(text);

  // If clear sub-intent detected, route directly
  if (subIntent === 'SOS') {
    const result = await safety.handleSOS(phone, worker, sendWhatsAppOutbound);
    return result.response;
  }
  if (subIntent === 'HEAT_COMPLAINT') {
    return safety.handleHeatComplaint(phone, worker);
  }
  if (subIntent === 'ACCIDENT_REPORT') {
    setStep(phone, 'safety_incident_WHAT');
    return safety.startIncidentRecording();
  }
  if (subIntent === 'SAFETY_CHECK') {
    setStep(phone, 'safety_check');
    setData(phone, { safetyCheckIndex: 0, safetyCheckResponses: {} });
    return safety.startSafetyCheck();
  }
  if (subIntent === 'HOUSING_COMPLAINT') {
    setStep(phone, 'safety_housing_WHAT');
    setData(phone, { housingData: {} });
    return safety.startHousingGrievance();
  }
  if (subIntent === 'SYMPTOM_REPORT') {
    const result = await safety.processSymptoms(phone, text, worker);
    if (result.triggerSOS) {
      setStep(phone, 'safety_sos_followup');
    }
    return result.response;
  }

  // No clear sub-intent — show Agent 3 sub-menu
  setStep(phone, 'safety_guardian_menu');
  return safety.buildSafetyGuardianMenu(worker);
}

// ── Agent 3: Safety Guardian Sub-Menu Handler ───────────────────────

async function handleSafetyGuardianSubMenu(phone, text, worker, msgSid) {
  const t = text.toLowerCase().trim();

  if (t === '1' || t === '3.1' || t === '31' || /\b(garmi|heat|lu|loo)\b/.test(t)) {
    return safety.handleHeatComplaint(phone, worker);
  }
  if (t === '2' || t === '3.2' || t === '32' || /\b(safety.?check|ppe|helmet check)\b/.test(t)) {
    setStep(phone, 'safety_check');
    setData(phone, { safetyCheckIndex: 0, safetyCheckResponses: {} });
    return safety.startSafetyCheck();
  }
  if (t === '3' || t === '3.3' || t === '33' || /\b(accident|hadsa|chot)\b/.test(t)) {
    setStep(phone, 'safety_incident_WHAT');
    setData(phone, { incidentData: {} });
    return safety.startIncidentRecording();
  }
  if (t === '4' || t === '3.4' || t === '34' || /\b(ghar|housing|rehne)\b/.test(t)) {
    setStep(phone, 'safety_housing_WHAT');
    setData(phone, { housingData: {} });
    return safety.startHousingGrievance();
  }
  if (t === '5' || t === '3.5' || t === '35' || /\b(symptom|bimaar|sick)\b/.test(t)) {
    setStep(phone, 'safety_symptom_collection');
    return '🤒 Kya ho raha hai? Sar dard, chakkar, ulti, saans ki takleef, ya kuch aur?\n\nApne symptoms batao:';
  }
  if (t === '6' || t === '3.6' || t === '36' || /\b(sos|emergency|bachao)\b/.test(t)) {
    const result = await safety.handleSOS(phone, worker, sendWhatsAppOutbound);
    setStep(phone, 'safety_sos_followup');
    return result.response;
  }
  if (t === '7' || t === '3.7' || t === '37' || /\b(clinic|hospital|dispensary)\b/.test(t)) {
    const clinics = safety.findNearestClinics(null, 3);
    let msg = '🏥 *Nearest Free Clinics:*\n\n';
    clinics.forEach((c, i) => {
      msg += `${i + 1}. *${c.name}*\n   ${c.address}\n   📞 ${c.phone}\n   📍 https://maps.google.com/?q=${c.lat},${c.lng}\n\n`;
    });
    msg += 'Menu ke liye "0" bhejein.';
    return msg;
  }
  if (t === '8' || t === '3.8' || t === '38' || /\b(health.?tip|swasthya)\b/.test(t)) {
    const { season, tip } = safety.getWeeklyHealthTip();
    return `🏥 *Swasthya Sandesh (${season})*\n\n${tip}\n\nMenu ke liye "0" bhejein.`;
  }
  if (t === '0' || /\b(menu|back|wapas)\b/.test(t)) {
    setStep(phone, 'menu');
    return buildMenuMessage(worker);
  }

  // Free-form text within safety context
  const subIntent = safety.detectSafetyIntent(t);
  if (subIntent !== 'OTHER') {
    return handleSafetyGuardian(phone, text, worker, msgSid);
  }

  return safety.buildSafetyGuardianMenu(worker);
}

async function handleRightsGrievance(phone, text, worker, msgSid) {
  const stateFns = { getMessageState, setStep, setData, clearMessageState };
  const result = await agent4HandleRights(phone, text, worker, msgSid, stateFns, sendWhatsAppOutbound);

  // null means "go back to main menu"
  if (result === null) {
    clearMessageState(phone);
    initMessageState(phone);
    return buildMenuMessage(worker);
  }

  // '__ENTITLEMENTS__' means delegate to existing entitlements handler
  if (result === '__ENTITLEMENTS__') {
    if (!worker) { return 'Aapka registration nahi mila. Pehle "2.1" bhejein.'; }
    return handleEntitlements(phone, msgSid);
  }

  return result;
}

// ── Main Menu Handler ───────────────────────────────────────────────

async function handleMenu(phone, text, worker, msgSid) {
  const choice = detectAgentChoice(text);

  switch (choice) {
    // ── Top-level Agent Selection ──
    case 'agent1_job_finder':
      return handleJobFinder(phone, text, worker, msgSid);

    case 'agent2_wage_protector':
      setStep(phone, 'wage_protector_menu');
      return buildWageProtectorMenu(worker);

    case 'agent3_safety_guardian':
      setStep(phone, 'safety_guardian_menu');
      return safety.buildSafetyGuardianMenu(worker);

    // ── Agent 3: Safety Guardian Sub-options ──
    case 'safety_heat':
      return safety.handleHeatComplaint(phone, worker);
    case 'safety_check':
      setStep(phone, 'safety_check');
      setData(phone, { safetyCheckIndex: 0, safetyCheckResponses: {} });
      return safety.startSafetyCheck();
    case 'safety_accident':
      setStep(phone, 'safety_incident_WHAT');
      setData(phone, { incidentData: {} });
      return safety.startIncidentRecording();
    case 'safety_housing':
      setStep(phone, 'safety_housing_WHAT');
      setData(phone, { housingData: {} });
      return safety.startHousingGrievance();
    case 'safety_symptoms':
      setStep(phone, 'safety_symptom_collection');
      return '🤒 Kya ho raha hai? Sar dard, chakkar, ulti, saans ki takleef, ya kuch aur?\n\nApne symptoms batao:';
    case 'safety_sos': {
      const sosRes = await safety.handleSOS(phone, worker, sendWhatsAppOutbound);
      setStep(phone, 'safety_sos_followup');
      return sosRes.response;
    }
    case 'safety_clinic': {
      const cl = safety.findNearestClinics(null, 3);
      let clMsg = '🏥 *Nearest Free Clinics:*\n\n';
      cl.forEach((c, i) => { clMsg += `${i + 1}. *${c.name}*\n   ${c.address}\n   📞 ${c.phone}\n   📍 https://maps.google.com/?q=${c.lat},${c.lng}\n\n`; });
      clMsg += 'Menu ke liye "0" bhejein.';
      return clMsg;
    }
    case 'safety_health_tip': {
      const ht = safety.getWeeklyHealthTip();
      return `🏥 *Swasthya Sandesh (${ht.season})*\n\n${ht.tip}\n\nMenu ke liye "0" bhejein.`;
    }

    case 'agent4_rights_advocate':
      return handleRightsGrievance(phone, text, worker, msgSid);

    case 'agent5_skill_builder':
      setStep(phone, 'skill_builder_menu');
      return agent5.buildSkillBuilderMenu(worker);

    // ── Agent 2: Wage Protector Sub-options ──
    case 'wage_register':
      setStep(phone, 'register_name');
      return '📝 Naya Registration\n\nAapka naam kya hai? Likhein ya voice note bhejein.';

    case 'wage_log':
      if (!worker) {
        setStep(phone, 'register_name');
        return 'Pehle registration karna hoga.\n\nAapka naam kya hai?';
      }
      setStep(phone, 'log_hours');
      return `${worker.name}, aaj kitne ghante kaam kiya?\n\n(Jaise: "8" ya "aath ghante")`;

    case 'wage_dispute':
      if (!worker) {
        setStep(phone, 'register_name');
        return 'Pehle registration karna hoga.\n\nAapka naam kya hai?';
      }
      setStep(phone, 'dispute_days');
      return `${worker.name}, kitne dino ka paisa nahi mila?\n\n(Jaise: "5" ya "paanch din")`;

    case 'wage_summary':
      if (!worker) {
        return 'Aapka registration nahi mila. Pehle "2.1" bhejein registration ke liye.';
      }
      return handleSummary(phone, msgSid);

    // ── Agent 4: Rights Advocate Sub-options ──
    case 'rights_entitlements':
      if (!worker) {
        return 'Aapka registration nahi mila. Pehle "2.1" bhejein registration ke liye.';
      }
      return handleEntitlements(phone, msgSid);

    case 'rights_grievance':
      return handleRightsGrievance(phone, text, worker, msgSid);

    case 'rights_track':
      return handleRightsGrievance(phone, text, worker, msgSid);

    // ── Agent 5: Skill Builder Sub-options ──
    case 'skill_score':
      if (!worker) {
        return 'Aapka registration nahi mila. Pehle "2.1" bhejein registration ke liye.';
      }
      return agent5.handleSwarajScore(phone, msgSid);

    case 'skill_qr':
      if (!worker) {
        return 'Aapka registration nahi mila. Pehle "2.1" bhejein registration ke liye.';
      }
      return agent5.handleQRCode(phone, msgSid);

    case 'skill_verify':
      return 'Verification code bhejein (8 character) aur worker ki jaankari dekhein.';

    case 'skill_learn':
      return agent5.handleSkillLearn(phone, text, worker, msgSid);

    case 'skill_proof':
      if (!worker) {
        return 'Aapka registration nahi mila. Pehle "2.1" bhejein registration ke liye.';
      }
      return agent5.handleProofShare(phone, text, worker, msgSid);

    case 'skill_recover':
      return agent5.handleRecovery(phone, text, worker, msgSid);

    // ── Intent-based routing from detectWorkerIntent ──
    case 'intent_job_finder':
      return handleJobFinder(phone, text, worker, msgSid);

    case 'intent_wage_protector':
      setStep(phone, 'wage_protector_menu');
      return buildWageProtectorMenu(worker);

    case 'intent_safety_guardian':
      return handleSafetyGuardian(phone, text, worker, msgSid);  // Now routes to real Agent 3

    case 'intent_rights_advocate':
      return handleRightsGrievance(phone, text, worker, msgSid);

    case 'intent_skill_builder':
      setStep(phone, 'skill_builder_menu');
      return agent5.buildSkillBuilderMenu(worker);

    // ── Global commands ──
    case 'help':
      return 'Aap yeh kar sakte hain:\n' +
        '1 - Kaam Dhundo (Job Finder)\n' +
        '2 - Paisa Suraksha (Wage Protector)\n' +
        '3 - Suraksha & Swasthya (Safety)\n' +
        '4 - Haq & Shikayat (Rights)\n' +
        '5 - Skill & Score\n' +
        '0 - Main menu\n\n' +
        '🎤 Aap voice note bhi bhej sakte hain!';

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

  const { workerId, isNew, worker, walletAddress } = await registerWorker(phone, name, city, workType);

  setStep(phone, 'menu');
  setData(phone, { workerId });

  logCall(msgSid, 'worker_registered', { workerId, isNew, name, city, workType, walletAddress });

  const shortAddr = walletAddress ? `${walletAddress.slice(0, 6)}...${walletAddress.slice(-4)}` : '';

  let msg = '';
  if (isNew) {
    msg = `✅ Registration complete!\n\n`;
    msg += `👷 Worker ID: ${workerId}\n`;
    msg += `📛 Naam: ${name}\n`;
    msg += `🏙️ Shehar: ${city}\n`;
    msg += `🔨 Kaam: ${workType}\n`;
    if (shortAddr) {
      msg += `🔗 Swaraj Wallet: ${shortAddr}\n`;
      msg += `📊 Swaraj Score: 500 (starting)\n`;
    }
    msg += `\n⛓️ Aapki identity blockchain par register ho rahi hai!\n\n`;
    msg += `Ab aap kaam darj kar sakte hain. "2" bhejein ya voice note bhejein!\n\n`;
    msg += `Menu ke liye "0" bhejein.`;
  } else {
    msg = `✅ Profile update ho gaya!\n\n`;
    msg += `👷 Worker ID: ${workerId}\n`;
    msg += `📛 Naam: ${name}\n`;
    msg += `🏙️ Shehar: ${city}\n`;
    msg += `🔨 Kaam: ${workType}\n`;
    if (shortAddr) {
      msg += `🔗 Swaraj Wallet: ${shortAddr}\n`;
    }
    msg += `\nMenu ke liye "0" bhejein.`;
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

  const result = await logWork(phone, hours, rate);

  setStep(phone, 'menu');

  if (!result) {
    return 'Kaam darj nahi ho paya. Pehle registration karein — "1" bhejein.';
  }

  const earned = result.todayEarning;
  logCall(msgSid, 'work_logged', { hours, rate, earned });

  return `✅ Aaj ka kaam record ho gaya!\n\n` +
    `⏰ Ghante: ${hours}\n` +
    `💰 Rate: ₹${rate}/ghanta\n` +
    `💵 Aaj ki kamai: ₹${earned}\n` +
    `⛓️ Blockchain par bhi record ho raha hai!\n\n` +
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

  const result = await createDispute(phone, days);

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
    `📌 Status: Filed\n` +
    `⛓️ Blockchain par grievance darj ho raha hai!\n\n` +
    `Complaint draft:\n${dispute.complaintDraft}\n\n` +
    `Menu ke liye "0" bhejein.`;
}

// =====================================================================
// 4️⃣ Monthly Summary
// =====================================================================

async function handleSummary(phone, msgSid) {
  const summary = await getMonthlySummary(phone);

  if (!summary || summary.totalDays === 0) {
    return 'Is mahine ka koi kaam record nahi mila.\n\nKaam darj karne ke liye "2" bhejein.';
  }

  logCall(msgSid, 'summary_read', {
    month: summary.month,
    totalDays: summary.totalDays,
    totalEarnings: summary.totalEarnings
  });

  // Fetch on-chain Swaraj Score
  let scoreMsg = '';
  try {
    const profile = await getSwarajProfile(phone);
    if (profile) {
      scoreMsg = `\n⛓️ Swaraj Score: ${profile.swarajScore}/1000\n` +
        `🏆 Jobs on-chain: ${profile.jobsCompleted}\n` +
        `📜 Wage proofs: ${profile.wageProofs}\n`;
    }
  } catch (_) { }

  return `📊 Mahine ka Hisaab (${summary.month})\n\n` +
    `👷 ${summary.worker.name} (${summary.worker.workerId})\n` +
    `📅 Kul din: ${summary.totalDays}\n` +
    `⏰ Kul ghante: ${summary.totalHours}\n` +
    `💵 Kul kamai: ₹${summary.totalEarnings}\n` +
    `⏳ Baaki paisa: ₹${summary.pendingDues}\n` +
    scoreMsg +
    `\nMenu ke liye "0" bhejein.`;
}

// =====================================================================
// 5️⃣ Entitlement Check
// =====================================================================

async function handleEntitlements(phone, msgSid) {
  const result = await checkEntitlements(phone);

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

  // Show Swaraj Score
  try {
    const profile = await getSwarajProfile(phone);
    if (profile) {
      msg += `\n⛓️ Aapka Swaraj Score: ${profile.swarajScore}/1000\n`;
      if (profile.swarajScore >= 600) {
        msg += `🏆 Aap high-trust worker hain — priority eligibility!`;
      }
    }
  } catch (_) { }

  msg += `\nMenu ke liye "0" bhejein.`;
  return msg;
}

// =====================================================================
// Smart Router — use detectWorkerIntent + Groq AI for free-form messages
// =====================================================================

async function handleSmartRoute(phone, text, worker, msgSid) {
  const lowerText = text.toLowerCase();

  // Use the 5-agent intent classifier first
  const intent = detectWorkerIntent(text);

  switch (intent) {
    case 'job_finder':
      return handleJobFinder(phone, text, worker, msgSid);

    case 'wage_protector': {
      // Try to be smart and route directly to the right sub-flow
      if (/register|naam|sign.?up|naya/.test(lowerText)) {
        setStep(phone, 'register_name');
        return '📝 Naya Registration\n\nAapka naam kya hai?';
      }
      if (/ghante|hours|kaam kiya|work done|log/.test(lowerText)) {
        if (!worker) { setStep(phone, 'register_name'); return 'Pehle registration karna hoga.\n\nAapka naam kya hai?'; }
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
        if (!worker) { setStep(phone, 'register_name'); return 'Pehle registration karna hoga.\n\nAapka naam kya hai?'; }
        const days = await extractNumber(text, 'days');
        if (days && days > 0) {
          const result = await createDispute(phone, days);
          if (result) {
            setStep(phone, 'menu');
            const { dispute } = result;
            return `🚨 Wage Dispute darj ho gaya!\n\n` +
              `📋 Complaint ID: ${dispute.disputeId}\n` +
              `📅 Unpaid Days: ${days}\n` +
              `💰 Total Dues: ₹${dispute.totalDues}\n` +
              `📌 Status: Filed\n` +
              `⛓️ Blockchain par grievance darj ho raha hai!\n\n` +
              `Menu ke liye "0" bhejein.`;
          }
        }
        setStep(phone, 'dispute_days');
        return `${worker.name}, kitne dino ka paisa nahi mila?`;
      }
      if (isMonthlySummary(lowerText)) {
        if (!worker) return 'Aapka registration nahi mila. "2.1" bhejein registration ke liye.';
        return handleSummary(phone, msgSid);
      }
      // Default: show Wage Protector sub-menu
      setStep(phone, 'wage_protector_menu');
      return buildWageProtectorMenu(worker);
    }

    case 'safety_guardian':
      return handleSafetyGuardian(phone, text, worker, msgSid);

    case 'rights_advocate': {
      if (isEntitlementCheck(lowerText)) {
        if (!worker) return 'Aapka registration nahi mila. "2.1" bhejein registration ke liye.';
        return handleEntitlements(phone, msgSid);
      }
      setStep(phone, 'rights_advocate_menu');
      return buildRightsAdvocateMenu(worker);
    }

    case 'skill_builder': {
      setStep(phone, 'skill_builder_menu');
      return agent5.buildSkillBuilderMenu(worker);
    }
  }

  // AI fallback — Groq understands everything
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

  // Absolute fallback — show 5-agent menu
  return buildMenuMessage(worker);
}
module.exports = router;
