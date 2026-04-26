/**
 * Agent 4: Haq & Shikayat (Rights Advocate) — WhatsApp Conversation Handler
 *
 * Stateful conversation handler for rights & grievances via WhatsApp.
 * Three flows:
 *   1. File Complaint:  menu → type select → describe → contractor → confirm → file → acknowledge
 *   2. Ask Rights:      menu → query → show rights + laws + helplines
 *   3. Track Complaint: menu → complaint ID → show status
 *
 * Uses messageState (setStep / setData) from the parent app.
 */

const {
  detectRightsIntent,
  extractComplaint,
  classifyRightsQuery,
  quickDetectComplaintType
} = require('./rightsGroq');

const {
  fileComplaint,
  trackComplaint,
  getRightsInfo,
  getRelevantHelplines,
  notifyUnion,
  sendAcknowledgement,
  getDetailedTopicInfo,
  getWorkerComplaintStats
} = require('./rightsService');

const { COMPLAINT_TYPES, LABOUR_RIGHTS, UNION_CONTACTS, COMPLAINT_STATUSES } = require('./constants');
const { logCall } = require('../utils/logger');

// ── Step Constants ───────────────────────────────────────────────────

const STEPS = {
  // Main sub-menu
  RIGHTS_MENU:           'rights_menu',
  // File complaint flow
  COMPLAINT_TYPE:        'complaint_type',
  COMPLAINT_DESCRIBE:    'complaint_describe',
  COMPLAINT_CONTRACTOR:  'complaint_contractor',
  COMPLAINT_LOCATION:    'complaint_location',
  COMPLAINT_CONFIRM:     'complaint_confirm',
  // Rights query flow
  RIGHTS_QUERY:          'rights_query',
  // Track complaint flow
  TRACK_COMPLAINT:       'track_complaint'
};

// =====================================================================
// Main Entry Point — called from message.js
// =====================================================================

/**
 * Handle the Agent 4 flow. Called when user selects "4" or when
 * detectWorkerIntent returns 'rights_advocate'.
 *
 * @param {string} phone - Normalized phone number
 * @param {string} text  - User's message text
 * @param {Object} worker - Worker document (or null)
 * @param {string} msgSid - Twilio message SID
 * @param {Object} stateFns - { getMessageState, setStep, setData, clearMessageState }
 * @param {Function} sendWhatsAppFn - For outbound notifications
 * @returns {string|null} Reply text (null = go back to menu)
 */
async function handleRightsAdvocate(phone, text, worker, msgSid, stateFns, sendWhatsAppFn) {
  const { getMessageState, setStep, setData } = stateFns;
  const state = getMessageState(phone);
  const step = state?.step;
  const lowerText = (text || '').toLowerCase().trim();

  logCall(msgSid, 'agent4_rights_advocate', { phone, text, step });

  // ── Back to main menu ──
  if (lowerText === '0' || /\b(menu|back|wapas|main menu)\b/.test(lowerText)) {
    return null; // Signal to caller to show main menu
  }

  // ── Route based on current step ──
  switch (step) {
    case STEPS.RIGHTS_MENU:
      return handleRightsMenu(phone, text, worker, msgSid, stateFns, sendWhatsAppFn);

    case STEPS.COMPLAINT_TYPE:
      return handleComplaintType(phone, text, worker, msgSid, stateFns);

    case STEPS.COMPLAINT_DESCRIBE:
      return handleComplaintDescribe(phone, text, worker, msgSid, stateFns);

    case STEPS.COMPLAINT_CONTRACTOR:
      return handleComplaintContractor(phone, text, worker, msgSid, stateFns);

    case STEPS.COMPLAINT_LOCATION:
      return handleComplaintLocation(phone, text, worker, msgSid, stateFns);

    case STEPS.COMPLAINT_CONFIRM:
      return handleComplaintConfirm(phone, text, worker, msgSid, stateFns, sendWhatsAppFn);

    case STEPS.RIGHTS_QUERY:
      return handleRightsQuery(phone, text, worker, msgSid, stateFns);

    case STEPS.TRACK_COMPLAINT:
      return handleTrackInput(phone, text, worker, msgSid, stateFns);

    default:
      // First entry — try smart intent detection
      return handleFirstEntry(phone, text, worker, msgSid, stateFns, sendWhatsAppFn);
  }
}

// =====================================================================
// First Entry — Smart Detection
// =====================================================================

async function handleFirstEntry(phone, text, worker, msgSid, stateFns, sendWhatsAppFn) {
  const { setStep, setData } = stateFns;
  const intent = detectRightsIntent(text);

  switch (intent) {
    case 'file_complaint': {
      // Try to extract complaint details from voice/text right away
      const extracted = await extractComplaint(text);

      if (extracted.type && extracted.description && extracted.description !== text) {
        // Rich extraction — jump to confirmation
        setData(phone, { complaint: extracted });
        setStep(phone, STEPS.COMPLAINT_CONFIRM);
        return buildComplaintConfirmMessage(extracted, worker);
      }

      if (extracted.type) {
        // At least we know the type
        setData(phone, { complaint: extracted });
        setStep(phone, STEPS.COMPLAINT_DESCRIBE);
        const typeDetails = COMPLAINT_TYPES[extracted.type];
        return `${typeDetails.icon} *${typeDetails.nameHi}*\n\n` +
          `Kya hua hai detail mein bataiye.\n` +
          `Voice note ya text mein likhein.\n\n` +
          `(Jaise: "Thekedaar ne 5 din ka paisa nahi diya, Rs 4000 baaki hai")`;
      }

      // No details extracted — show complaint type menu
      setStep(phone, STEPS.COMPLAINT_TYPE);
      return buildComplaintTypeMenu();
    }

    case 'track_complaint':
      setStep(phone, STEPS.TRACK_COMPLAINT);
      return '📋 *Shikayat Track Karein*\n\n' +
        'Apna Complaint ID bhejein (jaise: CMP-XXXX-XXXX)\n\n' +
        'Ya "sab" likhein apni saari shikayatein dekhne ke liye.';

    case 'ask_rights':
      return handleRightsQuery(phone, text, worker, msgSid, stateFns);

    case 'entitlements':
      // Delegate back to the existing entitlements handler
      return '__ENTITLEMENTS__'; // Signal to message.js to call handleEntitlements

    default:
      // Show rights advocate sub-menu
      setStep(phone, STEPS.RIGHTS_MENU);
      return buildRightsMainMenu(worker);
  }
}

// =====================================================================
// Rights Sub-Menu
// =====================================================================

function buildRightsMainMenu(worker) {
  const name = worker ? worker.name : 'Worker';

  return `⚖️ *Haq & Shikayat (Rights Advocate)*\n\n` +
    `Namaste ${name}! Aap yahan kya karna chahte hain?\n\n` +
    `1️⃣  📋 Shikayat Darj Karein (File Complaint)\n` +
    `2️⃣  📖 Apne Haq Jaanein (Know Your Rights)\n` +
    `3️⃣  🔍 Shikayat Track Karein (Track Complaint)\n` +
    `4️⃣  📊 Yojana Jaankari (Entitlements)\n\n` +
    `Number bhejein ya seedha apni baat likhein/bolein!\n` +
    `Menu ke liye "0" bhejein.`;
}

async function handleRightsMenu(phone, text, worker, msgSid, stateFns, sendWhatsAppFn) {
  const { setStep, setData } = stateFns;
  const t = text.toLowerCase().trim();

  // Option 1: File Complaint
  if (t === '1' || /\b(shikayat|complaint|grievance|file|darj|report)\b/.test(t)) {
    setStep(phone, STEPS.COMPLAINT_TYPE);
    return buildComplaintTypeMenu();
  }

  // Option 2: Know Your Rights
  if (t === '2' || /\b(haq|right|adhikaar|jaano|batao|kanoon|law)\b/.test(t)) {
    setStep(phone, STEPS.RIGHTS_QUERY);
    return `📖 *Apne Haq Jaanein*\n\n` +
      `Kis topic ke baare mein jaanna hai?\n\n` +
      `💰 Minimum Wages\n` +
      `⏰ Overtime\n` +
      `🛡️ Safety\n` +
      `🏥 Health/Pension\n` +
      `🍚 Ration/PDS\n` +
      `🏠 Housing/SRA\n` +
      `👶 Child Labour\n` +
      `👩 Maternity\n` +
      `📋 All Rights\n\n` +
      `Topic ka naam likhein ya "all" bhejein sab dekhne ke liye.`;
  }

  // Option 3: Track Complaint
  if (t === '3' || /\b(track|status|progress|meri shikayat)\b/.test(t)) {
    setStep(phone, STEPS.TRACK_COMPLAINT);
    return '🔍 *Shikayat Track Karein*\n\n' +
      'Apna Complaint ID bhejein (jaise: CMP-XXXX-XXXX)\n\n' +
      'Ya "sab" likhein apni saari shikayatein dekhne ke liye.';
  }

  // Option 4: Entitlements
  if (t === '4' || /\b(yojana|scheme|entitle|eligible|benefit)\b/.test(t)) {
    return '__ENTITLEMENTS__'; // Signal to message.js
  }

  // Try smart detection
  return handleFirstEntry(phone, text, worker, msgSid, stateFns, sendWhatsAppFn);
}

// =====================================================================
// File Complaint Flow
// =====================================================================

function buildComplaintTypeMenu() {
  let msg = `📋 *Shikayat Darj Karein*\n\n` +
    `Kis type ki shikayat hai?\n\n`;

  const types = Object.values(COMPLAINT_TYPES);
  types.forEach((t, i) => {
    msg += `${i + 1}️⃣  ${t.icon} ${t.nameHi}\n`;
  });

  msg += `\nNumber bhejein ya seedha apni problem bataiye.`;
  return msg;
}

async function handleComplaintType(phone, text, worker, msgSid, stateFns) {
  const { setStep, setData, getMessageState } = stateFns;
  const t = text.toLowerCase().trim();

  // Try number selection
  const num = parseInt(t, 10);
  const typeKeys = Object.keys(COMPLAINT_TYPES);

  let selectedType = null;

  if (num >= 1 && num <= typeKeys.length) {
    selectedType = typeKeys[num - 1];
  } else {
    // Try to detect type from text
    selectedType = quickDetectComplaintType(text) || null;
  }

  if (!selectedType) {
    // Try AI extraction
    const extracted = await extractComplaint(text);
    if (extracted.type) {
      selectedType = extracted.type;
      // If AI also extracted description, save it
      if (extracted.description && extracted.description !== text) {
        setData(phone, { complaint: { ...extracted, type: selectedType } });
        setStep(phone, STEPS.COMPLAINT_CONTRACTOR);
        const typeDetails = COMPLAINT_TYPES[selectedType];
        return `${typeDetails.icon} *${typeDetails.nameHi}*\n\n` +
          `Samjh gaye: "${extracted.description}"\n\n` +
          `Thekedaar/Contractor ka naam bataiye?\n` +
          `(Agar nahi pata toh "skip" bhejein)`;
      }
    }
  }

  if (!selectedType) {
    return `Samajh nahi aaya. Kripya number bhejein (1-${typeKeys.length}) ya apni problem bataiye.\n\n` +
      buildComplaintTypeMenu();
  }

  const typeDetails = COMPLAINT_TYPES[selectedType];
  setData(phone, { complaint: { type: selectedType } });
  setStep(phone, STEPS.COMPLAINT_DESCRIBE);

  return `${typeDetails.icon} *${typeDetails.nameHi}*\n\n` +
    `Kya hua hai detail mein bataiye. Voice note ya text mein likhein.\n\n` +
    `(Jaise: "${typeDetails.description}")`;
}

async function handleComplaintDescribe(phone, text, worker, msgSid, stateFns) {
  const { setStep, setData, getMessageState } = stateFns;
  const state = getMessageState(phone);
  const complaint = state?.data?.complaint || {};

  // Try to extract more details from the description
  const extracted = await extractComplaint(text);

  complaint.description = text;
  complaint.amountOwed = extracted.amountOwed || complaint.amountOwed;
  complaint.durationDays = extracted.durationDays || complaint.durationDays;
  complaint.severity = extracted.severity || complaint.severity || 'medium';

  // If AI found contractor name in the description, save it
  if (extracted.contractorName) {
    complaint.contractorName = extracted.contractorName;
  }
  if (extracted.location) {
    complaint.location = extracted.location;
  }

  setData(phone, { complaint });

  // If we already have contractor name, ask for location
  if (complaint.contractorName) {
    setStep(phone, STEPS.COMPLAINT_LOCATION);
    return `📝 Details saved!\n\n` +
      `📍 Kahan hua? Shehar ya site ka naam bataiye?\n` +
      `(Agar nahi pata toh "skip" bhejein)`;
  }

  setStep(phone, STEPS.COMPLAINT_CONTRACTOR);
  return `📝 Details saved!\n\n` +
    `🏗️ Thekedaar/Contractor ka naam bataiye?\n` +
    `(Agar nahi pata toh "skip" bhejein)`;
}

async function handleComplaintContractor(phone, text, worker, msgSid, stateFns) {
  const { setStep, setData, getMessageState } = stateFns;
  const state = getMessageState(phone);
  const complaint = state?.data?.complaint || {};
  const t = text.toLowerCase().trim();

  if (t !== 'skip' && t !== 'nahi pata' && t !== 'pata nahi') {
    complaint.contractorName = text.trim();
  }

  setData(phone, { complaint });

  // Check if we already have location
  if (complaint.location) {
    setStep(phone, STEPS.COMPLAINT_CONFIRM);
    return buildComplaintConfirmMessage(complaint, worker);
  }

  setStep(phone, STEPS.COMPLAINT_LOCATION);
  return `📍 Kahan hua? Shehar ya site ka naam bataiye?\n` +
    `(Agar nahi pata toh "skip" bhejein)`;
}

async function handleComplaintLocation(phone, text, worker, msgSid, stateFns) {
  const { setStep, setData, getMessageState } = stateFns;
  const state = getMessageState(phone);
  const complaint = state?.data?.complaint || {};
  const t = text.toLowerCase().trim();

  if (t !== 'skip' && t !== 'nahi pata' && t !== 'pata nahi') {
    complaint.location = text.trim();
  } else if (worker && worker.city) {
    complaint.location = worker.city;
  }

  setData(phone, { complaint });
  setStep(phone, STEPS.COMPLAINT_CONFIRM);
  return buildComplaintConfirmMessage(complaint, worker);
}

async function handleComplaintConfirm(phone, text, worker, msgSid, stateFns, sendWhatsAppFn) {
  const { setStep, setData, getMessageState, clearMessageState } = stateFns;
  const state = getMessageState(phone);
  const complaint = state?.data?.complaint || {};
  const t = text.toLowerCase().trim();

  if (t === 'yes' || t === 'haan' || t === 'ha' || t === 'confirm') {
    // File the complaint!
    const result = await fileComplaint({
      phone,
      type: complaint.type || 'other',
      description: complaint.description || 'No description',
      contractorName: complaint.contractorName,
      location: complaint.location,
      amountOwed: complaint.amountOwed,
      durationDays: complaint.durationDays,
      severity: complaint.severity || 'medium'
    });

    logCall(msgSid, 'complaint_filed', {
      phone,
      complaintId: result.complaint.complaintId,
      type: result.complaint.type,
      severity: complaint.severity
    });

    // Notify union
    notifyUnion({
      complaintId: result.complaint.complaintId,
      type: complaint.type,
      severity: complaint.severity,
      workerName: worker ? worker.name : 'Anonymous',
      phone,
      contractorName: complaint.contractorName,
      location: complaint.location,
      amountOwed: complaint.amountOwed,
      description: complaint.description,
      assignedUnion: result.complaint.assignedUnion,
      assignedContactPhone: result.complaint.assignedPhone
    }, sendWhatsAppFn);

    // Send acknowledgement
    sendAcknowledgement(phone, result.complaint, sendWhatsAppFn);

    setStep(phone, 'menu');

    const typeDetails = COMPLAINT_TYPES[result.complaint.type] || COMPLAINT_TYPES.other;

    return `✅ *Shikayat Darj Ho Gayi!*\n\n` +
      `📋 ID: *${result.complaint.complaintId}*\n` +
      `${typeDetails.icon} Type: ${typeDetails.nameHi}\n` +
      `📊 Status: Darj ✅\n` +
      `⚠️ Severity: ${(complaint.severity || 'medium').toUpperCase()}\n\n` +
      `📞 *Assigned:* ${result.complaint.assignedUnion}\n` +
      `☎️ Helpline: ${result.complaint.assignedPhone}\n\n` +
      `⚖️ *Kanoon:* ${typeDetails.legalBasis}\n` +
      `💡 *Saza:* ${typeDetails.penalty}\n` +
      `🔄 *Escalation:* ${typeDetails.escalation}\n\n` +
      `Yeh complaint ID sambhaal ke rakhein.\n` +
      `Track karne ke liye "4" bhejein.\n\n` +
      `Menu ke liye "0" bhejein.`;

  } else if (t === 'no' || t === 'nahi' || t === 'cancel' || t === 'radd') {
    setStep(phone, 'menu');
    return '❌ Shikayat cancel kar di gayi.\n\nMenu ke liye "0" bhejein.';

  } else if (t === 'edit' || t === 'badlo' || t === 'change') {
    setStep(phone, STEPS.COMPLAINT_TYPE);
    return 'Theek hai, phir se shuru karein.\n\n' + buildComplaintTypeMenu();

  } else {
    return 'Kripya *YES* bhejein confirm karne ke liye, *NO* cancel ke liye, ya *EDIT* badalne ke liye.';
  }
}

// =====================================================================
// Rights Query Flow
// =====================================================================

async function handleRightsQuery(phone, text, worker, msgSid, stateFns) {
  const { setStep } = stateFns;
  const t = text.toLowerCase().trim();

  logCall(msgSid, 'rights_query', { phone, text });

  // Classify the query
  const classification = await classifyRightsQuery(text);
  const topic = classification.topic;

  // Show all rights
  if (t === 'all' || t === 'sab' || t === 'sabhi' || !topic) {
    setStep(phone, 'menu');
    return buildAllRightsMessage();
  }

  // Get specific rights info
  const info = getRightsInfo(topic);

  // Try to get detailed data from files
  const detailedInfo = getDetailedTopicInfo(topic);

  setStep(phone, 'menu');

  let msg = `📖 *${topic.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())} — Aapke Haq*\n\n`;

  // Show matched rights
  info.rights.forEach((r, i) => {
    msg += `${i + 1}. *${r.rightHi}*\n`;
    msg += `   ${r.detail}\n`;
    msg += `   📜 ${r.law}\n`;
    msg += `   ☎️ Helpline: ${r.helpline}\n\n`;
  });

  // Show detailed info from data files if available
  if (detailedInfo) {
    if (detailedInfo.schemes) {
      msg += `\n📋 *Yojnaayein (Schemes):*\n`;
      detailedInfo.schemes.forEach((s, i) => {
        msg += `${i + 1}. ${s.nameHi || s.name}\n`;
        if (s.benefit || s.benefitHi) msg += `   → ${s.benefitHi || s.benefit}\n`;
      });
    }
    if (detailedInfo.helpline) {
      msg += `\n📞 Helpline: ${detailedInfo.helpline}\n`;
    }
  }

  // Show relevant helplines
  if (info.helplines.length > 0) {
    msg += `\n📞 *Helplines:*\n`;
    info.helplines.forEach(h => {
      msg += `• ${h.name}: ${h.phone}\n`;
    });
  }

  if (classification.needsLegalRef && info.laws.length > 0) {
    msg += `\n📜 *Relevant Laws:*\n`;
    info.laws.forEach(law => {
      msg += `• ${law}\n`;
    });
  }

  msg += `\nAur kuch jaanna hai? Topic likhein ya "0" bhejein menu ke liye.`;

  return msg;
}

function buildAllRightsMessage() {
  let msg = `📖 *Mazdooron ke 10 Buniyaadi Haq*\n\n`;

  LABOUR_RIGHTS.forEach((r, i) => {
    msg += `${i + 1}. *${r.rightHi}*\n`;
    msg += `   ${r.detail}\n`;
    msg += `   📜 ${r.law}\n\n`;
  });

  msg += `\n📞 *Zaroori Helplines:*\n`;
  msg += `• Labour Helpline: 14434\n`;
  msg += `• e-Shram: 1800-11-4434\n`;
  msg += `• BOCW Board: 1800-345-6789\n`;
  msg += `• Childline: 1098\n`;
  msg += `• Women Helpline: 181\n`;
  msg += `• Police: 100\n\n`;

  msg += `Shikayat darj karne ke liye "1" bhejein.\n`;
  msg += `Menu ke liye "0" bhejein.`;

  return msg;
}

// =====================================================================
// Track Complaint Flow
// =====================================================================

async function handleTrackInput(phone, text, worker, msgSid, stateFns) {
  const { setStep } = stateFns;
  const t = text.trim();

  logCall(msgSid, 'track_complaint', { phone, text });

  // Show all complaints for this phone
  if (t.toLowerCase() === 'sab' || t.toLowerCase() === 'all' || t.toLowerCase() === 'sabhi') {
    const result = await trackComplaint({ phone });

    if (!result.success) {
      setStep(phone, 'menu');
      return `📋 Aapki koi shikayat darj nahi hai.\n\n` +
        `Nayi shikayat ke liye "4" bhejein → "1" (File Complaint)\n` +
        `Menu ke liye "0" bhejein.`;
    }

    setStep(phone, 'menu');
    return buildComplaintListMessage(result.complaints);
  }

  // Look up by complaint ID
  const idMatch = t.match(/CMP-[A-Z0-9]+-[A-Z0-9]+/i);
  const complaintId = idMatch ? idMatch[0].toUpperCase() : t.toUpperCase();

  const result = await trackComplaint({ complaintId });

  if (!result.success) {
    // Try by phone
    const phoneResult = await trackComplaint({ phone });
    if (phoneResult.success) {
      setStep(phone, 'menu');
      return `Yeh ID nahi mili. Lekin aapki yeh shikayatein hain:\n\n` +
        buildComplaintListMessage(phoneResult.complaints);
    }

    setStep(phone, 'menu');
    return `❌ Complaint ID "${complaintId}" nahi mili.\n\n` +
      `Sahi ID bhejein (jaise: CMP-XXXX-XXXX)\n` +
      `Ya "sab" likhein sab dekhne ke liye.\n` +
      `Menu ke liye "0" bhejein.`;
  }

  setStep(phone, 'menu');
  const c = result.complaints[0];
  return buildComplaintDetailMessage(c);
}

// =====================================================================
// Message Builders
// =====================================================================

function buildComplaintConfirmMessage(complaint, worker) {
  const typeDetails = COMPLAINT_TYPES[complaint.type] || COMPLAINT_TYPES.other;
  const name = worker ? worker.name : 'Worker';

  let msg = `📋 *Shikayat Confirm Karein*\n\n`;
  msg += `👤 Naam: ${name}\n`;
  msg += `${typeDetails.icon} Type: ${typeDetails.nameHi}\n`;
  if (complaint.description) msg += `📝 Detail: ${complaint.description.substring(0, 100)}${complaint.description.length > 100 ? '...' : ''}\n`;
  if (complaint.contractorName) msg += `🏗️ Contractor: ${complaint.contractorName}\n`;
  if (complaint.location) msg += `📍 Location: ${complaint.location}\n`;
  if (complaint.amountOwed) msg += `💰 Amount: Rs ${complaint.amountOwed}\n`;
  if (complaint.durationDays) msg += `📅 Days: ${complaint.durationDays}\n`;
  msg += `⚠️ Severity: ${(complaint.severity || 'medium').toUpperCase()}\n`;

  msg += `\n⚖️ Legal: ${typeDetails.legalBasis}\n`;
  msg += `💡 Penalty: ${typeDetails.penalty}\n`;

  msg += `\n*YES* bhejein darj karne ke liye\n`;
  msg += `*NO* cancel ke liye\n`;
  msg += `*EDIT* badalne ke liye`;

  return msg;
}

function buildComplaintListMessage(complaints) {
  let msg = `📋 *Aapki Shikayatein:*\n\n`;

  complaints.forEach((c, i) => {
    msg += `${i + 1}. ${c.icon} *${c.complaintId}*\n`;
    msg += `   Type: ${c.typeName}\n`;
    msg += `   Status: ${c.statusIcon} ${c.statusLabel}\n`;
    if (c.contractorName) msg += `   Contractor: ${c.contractorName}\n`;
    const date = new Date(c.filedDate);
    msg += `   Date: ${date.toLocaleDateString('en-IN')}\n\n`;
  });

  msg += `Kisi complaint ki detail ke liye uska ID bhejein.\n`;
  msg += `Menu ke liye "0" bhejein.`;
  return msg;
}

function buildComplaintDetailMessage(complaint) {
  const typeDetails = COMPLAINT_TYPES[complaint.type] || COMPLAINT_TYPES.other;

  let msg = `📋 *Complaint Detail*\n\n`;
  msg += `🆔 ID: *${complaint.complaintId}*\n`;
  msg += `${complaint.icon} Type: ${complaint.typeName}\n`;
  msg += `${complaint.statusIcon} Status: *${complaint.statusLabel}*\n\n`;

  if (complaint.description) msg += `📝 ${complaint.description}\n\n`;
  if (complaint.contractorName) msg += `🏗️ Contractor: ${complaint.contractorName}\n`;
  if (complaint.location) msg += `📍 Location: ${complaint.location}\n`;
  if (complaint.amountOwed) msg += `💰 Amount: Rs ${complaint.amountOwed}\n`;

  msg += `\n📞 *Assigned:* ${complaint.assignedUnion}\n`;
  if (complaint.assignedPhone) msg += `☎️ Contact: ${complaint.assignedPhone}\n`;

  if (complaint.legalBasis) msg += `\n⚖️ ${complaint.legalBasis}\n`;

  const date = new Date(complaint.filedDate);
  msg += `\n📅 Filed: ${date.toLocaleDateString('en-IN')}\n`;

  msg += `\nMenu ke liye "0" bhejein.`;
  return msg;
}

// ── Export ────────────────────────────────────────────────────────────

module.exports = {
  handleRightsAdvocate,
  STEPS
};
