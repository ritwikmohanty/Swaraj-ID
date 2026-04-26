/**
 * Agent 1: Kaam Dhundo (Job Finder) — WhatsApp Conversation Handler
 *
 * Stateful conversation handler for job finding via WhatsApp.
 * Two flows:
 *   Worker:     menu → city → skill → results → apply
 *   Contractor: menu → extract demand → confirm → create → notify
 *
 * Uses messageState (setStep / setData) from the parent app.
 */

const {
  detectJobRole,
  extractJobSearch,
  extractContractorDemand,
  normalizeSkill,
  normalizeCity,
  getWageTier
} = require('./index');

const {
  searchJobs,
  applyToJob,
  getRecommendations,
  createDemand,
  notifyMatchedWorkers,
  getContractorJobs
} = require('./jobFinderService');

const { logCall } = require('../utils/logger');

// ── Step Constants ───────────────────────────────────────────────────

const STEPS = {
  // Worker flow
  JOB_ROLE_SELECT:     'job_role_select',
  JOB_SEARCH_CITY:     'job_search_city',
  JOB_SEARCH_SKILL:    'job_search_skill',
  JOB_RESULTS:         'job_results',
  // Contractor flow  
  CONTRACTOR_DEMAND:   'contractor_demand',
  CONTRACTOR_CITY:     'contractor_city',
  CONTRACTOR_SKILL:    'contractor_skill',
  CONTRACTOR_COUNT:    'contractor_count',
  CONTRACTOR_BUDGET:   'contractor_budget',
  CONTRACTOR_CONFIRM:  'contractor_confirm'
};

// =====================================================================
// Main Entry Point — called from message.js handleMenu / handleJobFinder
// =====================================================================

/**
 * Handle the Agent 1 flow. Called when user selects "1" or when
 * detectWorkerIntent returns 'job_finder'.
 *
 * @param {string} phone - Normalized phone number
 * @param {string} text  - User's message text
 * @param {Object} worker - Worker document (or null)
 * @param {string} msgSid - Twilio message SID
 * @param {Object} stateFns - { getMessageState, setStep, setData, clearMessageState }
 * @param {Function} sendWhatsAppFn - For outbound notifications
 * @returns {string|Object} Reply text (or { text, mediaUrl })
 */
async function handleJobFinder(phone, text, worker, msgSid, stateFns, sendWhatsAppFn) {
  const { getMessageState, setStep, setData } = stateFns;
  const state = getMessageState(phone);
  const step = state?.step;
  const lowerText = (text || '').toLowerCase().trim();

  logCall(msgSid, 'agent1_job_finder', { phone, text, step });

  // ── Back to main menu ──
  if (lowerText === '0' || /\b(menu|back|wapas|main menu)\b/.test(lowerText)) {
    return null; // Signal to caller to show main menu
  }

  // ── Route based on current step ──

  switch (step) {
    case STEPS.JOB_ROLE_SELECT:
      return handleRoleSelect(phone, text, worker, msgSid, stateFns, sendWhatsAppFn);

    case STEPS.JOB_SEARCH_CITY:
      return handleSearchCity(phone, text, worker, msgSid, stateFns);

    case STEPS.JOB_SEARCH_SKILL:
      return handleSearchSkill(phone, text, worker, msgSid, stateFns);

    case STEPS.JOB_RESULTS:
      return handleJobApply(phone, text, worker, msgSid, stateFns);

    case STEPS.CONTRACTOR_DEMAND:
      return handleContractorDemand(phone, text, worker, msgSid, stateFns, sendWhatsAppFn);

    case STEPS.CONTRACTOR_CITY:
      return handleContractorCity(phone, text, worker, msgSid, stateFns);

    case STEPS.CONTRACTOR_SKILL:
      return handleContractorSkill(phone, text, worker, msgSid, stateFns);

    case STEPS.CONTRACTOR_COUNT:
      return handleContractorCount(phone, text, worker, msgSid, stateFns);

    case STEPS.CONTRACTOR_BUDGET:
      return handleContractorBudget(phone, text, worker, msgSid, stateFns, sendWhatsAppFn);

    case STEPS.CONTRACTOR_CONFIRM:
      return handleContractorConfirm(phone, text, worker, msgSid, stateFns, sendWhatsAppFn);

    default:
      // First entry — try smart extraction from voice/text
      return handleFirstEntry(phone, text, worker, msgSid, stateFns, sendWhatsAppFn);
  }
}

// =====================================================================
// First Entry — Smart Detection
// =====================================================================

async function handleFirstEntry(phone, text, worker, msgSid, stateFns, sendWhatsAppFn) {
  const { setStep, setData } = stateFns;
  const role = detectJobRole(text);

  if (role === 'contractor') {
    // Try to extract everything at once from voice note
    const demand = await extractContractorDemand(text);

    if (demand.city && demand.skill && demand.count) {
      // We have enough — show confirmation
      setData(phone, { demand });
      setStep(phone, STEPS.CONTRACTOR_CONFIRM);
      return buildContractorConfirmMessage(demand);
    }

    if (demand.city || demand.skill || demand.count) {
      // Partial — fill in what we have, ask for the rest
      setData(phone, { demand });
      if (!demand.city) {
        setStep(phone, STEPS.CONTRACTOR_CITY);
        return '🏗️ *Contractor Demand*\n\nKis shehar mein workers chahiye?\n\n(Jaise: Mumbai, Pune, Delhi)';
      }
      if (!demand.skill) {
        setStep(phone, STEPS.CONTRACTOR_SKILL);
        return `🏗️ *Contractor Demand*\n\n${demand.city} mein kaunsa kaam hai?\n\n(Jaise: Painting, Construction, Plumbing, Electrical)`;
      }
      if (!demand.count) {
        setStep(phone, STEPS.CONTRACTOR_COUNT);
        return `🏗️ *Contractor Demand*\n\n${demand.city} mein ${demand.skill} ke kitne workers chahiye?\n\n(Jaise: 5, 10)`;
      }
    }

    // Nothing extracted — start from city
    setData(phone, { demand: {} });
    setStep(phone, STEPS.CONTRACTOR_CITY);
    return '🏗️ *Naya Demand — Workers Hire Karein*\n\nKis shehar mein workers chahiye?\n\n(Jaise: Mumbai, Pune, Delhi)';
  }

  // ── Worker Flow ──
  // Try smart extraction from voice note
  const search = await extractJobSearch(text);

  if (search.city && search.skill) {
    // Full extraction — jump straight to results
    setData(phone, { search });
    return await showJobResults(phone, search, worker, msgSid, stateFns);
  }

  if (search.city) {
    setData(phone, { search });
    setStep(phone, STEPS.JOB_SEARCH_SKILL);
    return `🔍 *Kaam Dhundo*\n\n${search.city} mein kaunsa kaam dhundh rahe ho?\n\n` +
      `🔨 Construction\n🎨 Painting\n🔧 Plumbing\n⚡ Electrical\n🪚 Carpentry\n🏠 Domestic\n👷 General Labour\n\n` +
      `Kaam ka naam likhein ya voice note bhejein.`;
  }

  if (search.skill) {
    setData(phone, { search });
    setStep(phone, STEPS.JOB_SEARCH_CITY);
    return `🔍 *Kaam Dhundo*\n\n${search.skill} ka kaam kis shehar mein chahiye?\n\n(Jaise: Mumbai, Pune, Delhi)`;
  }

  // Nothing extracted — check if worker has city, offer recommendations or ask
  if (worker && worker.city && worker.city !== 'Unknown') {
    // Try to show recommendations directly
    const recs = await getRecommendations(phone);
    if (recs.length > 0) {
      setData(phone, { search: { city: worker.city, skill: null }, results: recs });
      setStep(phone, STEPS.JOB_RESULTS);
      return buildJobResultsMessage(recs, worker);
    }
  }

  // Ask: are you a worker or contractor?
  setStep(phone, STEPS.JOB_ROLE_SELECT);
  return `🔍 *Kaam Dhundo (Job Finder)*\n\n` +
    `Aap kya karna chahte hain?\n\n` +
    `1️⃣  Kaam dhundho (Worker)\n` +
    `2️⃣  Workers hire karo (Contractor)\n\n` +
    `Number bhejein ya seedha bolein!\n` +
    `Menu ke liye "0" bhejein.`;
}

// =====================================================================
// Worker Flow Steps
// =====================================================================

async function handleRoleSelect(phone, text, worker, msgSid, stateFns, sendWhatsAppFn) {
  const { setStep, setData } = stateFns;
  const t = text.toLowerCase().trim();

  if (t === '1' || /\b(kaam|worker|dhundo|search|find|job)\b/.test(t)) {
    if (worker && worker.city && worker.city !== 'Unknown') {
      setData(phone, { search: { city: worker.city, skill: null } });
      setStep(phone, STEPS.JOB_SEARCH_SKILL);
      return `🔍 *Kaam Dhundo*\n\n${worker.city} mein kaunsa kaam dhundh rahe ho?\n\n` +
        `🔨 Construction\n🎨 Painting\n🔧 Plumbing\n⚡ Electrical\n🪚 Carpentry\n🏠 Domestic\n👷 General Labour\n\n` +
        `Kaam ka naam likhein ya voice note bhejein.`;
    }
    setData(phone, { search: {} });
    setStep(phone, STEPS.JOB_SEARCH_CITY);
    return '🔍 *Kaam Dhundo*\n\nKis shehar mein kaam dhundh rahe ho?\n\n(Jaise: Mumbai, Pune, Delhi)';
  }

  if (t === '2' || /\b(contractor|hire|theka|thekedaar|workers? chahiye|demand)\b/.test(t)) {
    setData(phone, { demand: {} });
    setStep(phone, STEPS.CONTRACTOR_CITY);
    return '🏗️ *Naya Demand — Workers Hire Karein*\n\nKis shehar mein workers chahiye?\n\n(Jaise: Mumbai, Pune, Delhi)';
  }

  // Couldn't understand — try smart extraction
  return handleFirstEntry(phone, text, worker, msgSid, stateFns, sendWhatsAppFn);
}

async function handleSearchCity(phone, text, worker, msgSid, stateFns) {
  const { setStep, setData, getMessageState } = stateFns;
  const city = normalizeCity(text.trim()) || text.trim();

  const state = getMessageState(phone);
  const search = { ...(state?.data?.search || {}), city };
  setData(phone, { search });
  setStep(phone, STEPS.JOB_SEARCH_SKILL);

  return `🔍 *Kaam Dhundo*\n\n${city} mein kaunsa kaam dhundh rahe ho?\n\n` +
    `🔨 Construction\n🎨 Painting\n🔧 Plumbing\n⚡ Electrical\n🪚 Carpentry\n🏠 Domestic\n👷 General Labour\n\n` +
    `Kaam ka naam likhein ya "all" bhejein sab dekhne ke liye.`;
}

async function handleSearchSkill(phone, text, worker, msgSid, stateFns) {
  const { getMessageState } = stateFns;
  const state = getMessageState(phone);
  const search = state?.data?.search || {};

  const skill = text.trim().toLowerCase() === 'all' ? null : (normalizeSkill(text.trim()) || text.trim());
  search.skill = skill;

  return await showJobResults(phone, search, worker, msgSid, stateFns);
}

async function showJobResults(phone, search, worker, msgSid, stateFns) {
  const { setStep, setData } = stateFns;

  const jobs = await searchJobs({
    city: search.city,
    skill: search.skill,
    limit: 5
  });

  if (jobs.length === 0) {
    // Try broader search without skill filter
    const broadJobs = search.skill ? await searchJobs({ city: search.city, skill: null, limit: 5 }) : [];

    if (broadJobs.length === 0) {
      setStep(phone, STEPS.JOB_SEARCH_CITY);
      return `😔 *Koi kaam nahi mila*\n\n` +
        `${search.city || 'Is shehar'}${search.skill ? ` mein ${search.skill} ka` : ' mein'} abhi koi opening nahi hai.\n\n` +
        `Kya karein?\n` +
        `• Doosra shehar try karein — shehar ka naam likhein\n` +
        `• Menu ke liye "0" bhejein`;
    }

    // Show broader results
    setData(phone, { search, results: broadJobs });
    setStep(phone, STEPS.JOB_RESULTS);
    return `${search.skill} ka kaam nahi mila, lekin ${search.city} mein yeh openings hain:\n\n` +
      buildJobResultsMessage(broadJobs, worker);
  }

  setData(phone, { search, results: jobs });
  setStep(phone, STEPS.JOB_RESULTS);

  logCall(msgSid, 'job_search_results', { phone, city: search.city, skill: search.skill, count: jobs.length });

  return buildJobResultsMessage(jobs, worker);
}

async function handleJobApply(phone, text, worker, msgSid, stateFns) {
  const { getMessageState, setStep, setData } = stateFns;
  const state = getMessageState(phone);
  const results = state?.data?.results || [];
  const t = text.trim();

  // Check for "search again" or new city
  if (/\b(search|phir se|doosra|naya search)\b/.test(t.toLowerCase())) {
    setStep(phone, STEPS.JOB_SEARCH_CITY);
    return '🔍 Kis shehar mein kaam dhundh rahe ho?';
  }

  // Parse selection number
  const num = parseInt(t, 10);
  if (isNaN(num) || num < 1 || num > results.length) {
    return `Kripya job number bhejein (1-${results.length})\n\nDoosri search ke liye "search" likhein.\nMenu ke liye "0" bhejein.`;
  }

  const selectedJob = results[num - 1];
  const result = await applyToJob(phone, selectedJob.jobId);

  logCall(msgSid, 'job_applied', { phone, jobId: selectedJob.jobId, success: result.success });

  if (!result.success) {
    return `❌ ${result.message}\n\nDoosri job ke liye number bhejein.\nMenu ke liye "0" bhejein.`;
  }

  setStep(phone, 'menu');

  return `✅ *Apply Ho Gaya!*\n\n` +
    `📍 ${selectedJob.city} — ${selectedJob.skill}\n` +
    `💰 Rate: Rs ${selectedJob.budget || 'TBD'}/din\n` +
    `📅 Date: ${selectedJob.jobDate}\n\n` +
    `Contractor ko notify kar diya gaya hai.\n` +
    `Jab woh accept karein, aapko confirmation milega.\n\n` +
    `Menu ke liye "0" bhejein.`;
}

// =====================================================================
// Contractor Flow Steps
// =====================================================================

async function handleContractorDemand(phone, text, worker, msgSid, stateFns, sendWhatsAppFn) {
  // Full voice note extraction attempt
  const demand = await extractContractorDemand(text);
  const { setStep, setData, getMessageState } = stateFns;
  const state = getMessageState(phone);
  const existing = state?.data?.demand || {};

  const merged = {
    city: demand.city || existing.city,
    skill: demand.skill || existing.skill,
    count: demand.count || existing.count,
    budget: demand.budget || existing.budget,
    jobDate: demand.jobDate || existing.jobDate
  };

  setData(phone, { demand: merged });

  if (merged.city && merged.skill && merged.count) {
    setStep(phone, STEPS.CONTRACTOR_CONFIRM);
    return buildContractorConfirmMessage(merged);
  }

  if (!merged.city) {
    setStep(phone, STEPS.CONTRACTOR_CITY);
    return '🏗️ Kis shehar mein workers chahiye?';
  }
  if (!merged.skill) {
    setStep(phone, STEPS.CONTRACTOR_SKILL);
    return `🏗️ ${merged.city} mein kaunsa kaam hai?`;
  }
  if (!merged.count) {
    setStep(phone, STEPS.CONTRACTOR_COUNT);
    return `🏗️ ${merged.city} mein ${merged.skill} ke kitne workers chahiye?`;
  }
}

async function handleContractorCity(phone, text, worker, msgSid, stateFns) {
  const { setStep, setData, getMessageState } = stateFns;
  const state = getMessageState(phone);
  const demand = state?.data?.demand || {};

  demand.city = normalizeCity(text.trim()) || text.trim();
  setData(phone, { demand });
  setStep(phone, STEPS.CONTRACTOR_SKILL);

  return `🏗️ *${demand.city}* mein kaunsa kaam hai?\n\n` +
    `🔨 Construction\n🎨 Painting\n🔧 Plumbing\n⚡ Electrical\n🪚 Carpentry\n⚙️ Welding\n👷 General Labour\n\n` +
    `Kaam ka naam likhein.`;
}

async function handleContractorSkill(phone, text, worker, msgSid, stateFns) {
  const { setStep, setData, getMessageState } = stateFns;
  const state = getMessageState(phone);
  const demand = state?.data?.demand || {};

  demand.skill = normalizeSkill(text.trim()) || text.trim();
  setData(phone, { demand });
  setStep(phone, STEPS.CONTRACTOR_COUNT);

  return `🏗️ ${demand.city} mein ${demand.skill} ke *kitne workers* chahiye?\n\n(Jaise: 5, 10, 15)`;
}

async function handleContractorCount(phone, text, worker, msgSid, stateFns) {
  const { setStep, setData, getMessageState } = stateFns;
  const state = getMessageState(phone);
  const demand = state?.data?.demand || {};

  const num = parseInt(text.replace(/\D/g, ''), 10);
  if (!num || num < 1 || num > 100) {
    return 'Kripya sahi number bhejein (1-100)';
  }

  demand.count = num;
  setData(phone, { demand });
  setStep(phone, STEPS.CONTRACTOR_BUDGET);

  return `🏗️ ${demand.count} ${demand.skill} workers, ${demand.city}\n\n` +
    `Ek din ka rate kitna denge? (Rs mein)\n\n(Jaise: 800, 1000, 1200)\n\n` +
    `Skip karne ke liye "skip" bhejein.`;
}

async function handleContractorBudget(phone, text, worker, msgSid, stateFns, sendWhatsAppFn) {
  const { setStep, setData, getMessageState } = stateFns;
  const state = getMessageState(phone);
  const demand = state?.data?.demand || {};

  if (text.toLowerCase().trim() !== 'skip') {
    const budget = parseInt(text.replace(/\D/g, ''), 10);
    if (budget && budget > 0) {
      demand.budget = budget;
    }
  }

  setData(phone, { demand });
  setStep(phone, STEPS.CONTRACTOR_CONFIRM);

  return buildContractorConfirmMessage(demand);
}

async function handleContractorConfirm(phone, text, worker, msgSid, stateFns, sendWhatsAppFn) {
  const { setStep, setData, getMessageState, clearMessageState } = stateFns;
  const state = getMessageState(phone);
  const demand = state?.data?.demand || {};
  const t = text.toLowerCase().trim();

  if (t === 'yes' || t === 'haan' || t === 'ha' || t === 'confirm') {
    // Create the demand!
    const result = await createDemand({
      contractorPhone: phone,
      city: demand.city,
      skill: demand.skill,
      count: demand.count,
      budget: demand.budget || 0,
      jobDate: demand.jobDate
    });

    logCall(msgSid, 'contractor_demand_created', {
      phone,
      jobId: result.job.jobId,
      workers: result.workers.length,
      totalCandidates: result.totalCandidates
    });

    // Notify matched workers
    const notified = notifyMatchedWorkers(result.workers, result.job, sendWhatsAppFn);

    setStep(phone, 'menu');

    let msg = `✅ *Demand Posted!*\n\n`;
    msg += `📍 ${result.job.city} — ${result.job.skill}\n`;
    msg += `👷 ${result.workers.length} workers matched\n`;
    msg += `💰 Rate: Rs ${result.job.budget || 'TBD'}/din\n`;
    msg += `📅 Date: ${result.job.jobDate}\n\n`;

    if (result.workers.length > 0) {
      msg += `📋 *Matched Workers:*\n`;
      result.workers.forEach((w, i) => {
        msg += `${i + 1}. ${w.name} — Score: ${w.swarajScore} (${w.wageTier})\n`;
      });
      msg += `\n📲 ${notified} workers ko WhatsApp notification bhej diya hai.\n`;
      msg += `Jab woh YES bhejein, unka status update ho jayega.\n`;
    } else {
      msg += `⚠️ Is city mein matching workers nahi mile.\n`;
      msg += `Workers jab register karenge, unhe auto-match kar diya jayega.\n`;
    }

    msg += `\nMenu ke liye "0" bhejein.`;
    return msg;

  } else if (t === 'no' || t === 'nahi' || t === 'cancel' || t === 'radd') {
    setStep(phone, 'menu');
    return '❌ Demand cancel kar diya gaya.\n\nMenu ke liye "0" bhejein.';

  } else if (t === 'edit' || t === 'badlo' || t === 'change') {
    setStep(phone, STEPS.CONTRACTOR_CITY);
    return '🏗️ Theek hai, phir se shuru karein.\n\nKis shehar mein workers chahiye?';

  } else {
    return 'Kripya *YES* bhejein confirm karne ke liye, *NO* cancel ke liye, ya *EDIT* badalne ke liye.';
  }
}

// =====================================================================
// Message Builders
// =====================================================================

function buildJobResultsMessage(jobs, worker) {
  const name = worker ? worker.name : 'Worker';

  let msg = `🔍 *${name}, yeh openings mili:*\n\n`;

  jobs.forEach((j, i) => {
    msg += `${i + 1}️⃣  *${j.skill}* — ${j.city}\n`;
    msg += `   💰 Rs ${j.budget || 'TBD'}/din\n`;
    msg += `   📅 ${j.jobDate}\n`;
    msg += `   👷 ${j.remainingSlots} jagah baaki\n\n`;
  });

  msg += `Apply karne ke liye job number bhejein (1-${jobs.length})\n`;
  msg += `Naya search: "search" likhein\n`;
  msg += `Menu ke liye "0" bhejein.`;

  return msg;
}

function buildContractorConfirmMessage(demand) {
  let msg = `🏗️ *Demand Confirm Karein*\n\n`;
  msg += `📍 Shehar: ${demand.city}\n`;
  msg += `🔨 Kaam: ${demand.skill}\n`;
  msg += `👷 Workers: ${demand.count}\n`;
  msg += `💰 Rate: Rs ${demand.budget || 'TBD'}/din\n`;
  if (demand.jobDate) msg += `📅 Date: ${demand.jobDate}\n`;
  msg += `\n*YES* bhejein confirm karne ke liye\n`;
  msg += `*NO* cancel ke liye\n`;
  msg += `*EDIT* badalne ke liye`;

  return msg;
}

// ── Export ────────────────────────────────────────────────────────────

module.exports = {
  handleJobFinder,
  STEPS
};
