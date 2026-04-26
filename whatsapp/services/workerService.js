/**
 * Worker Service
 * Manages worker profiles, daily work logs, wage disputes, and monthly summaries.
 * Persists data to MongoDB (mongoose).
 */

const Worker = require('../models/Worker');
const Toli = require('../models/Toli');
const Dispute = require('../models/Dispute');
const VerificationCode = require('../models/VerificationCode');
const blockchain = require('./blockchainService');

// Use mongoose model's generateCode - we need to require it properly
const crypto = require('crypto');

function genVerificationCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return code;
}

// ── Helpers ──────────────────────────────────────────────────────────

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function monthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function docToObject(doc) {
  if (!doc) return null;
  const o = doc.toObject ? doc.toObject() : doc;
  return JSON.parse(JSON.stringify(o));
}

// ── Worker Registration ──────────────────────────────────────────────

/**
 * Register a new worker (identified by phone number).
 */
async function registerWorker(phone, name, city, workType) {
  const walletAddress = blockchain.getAddressForPhone(phone);
  let worker = await Worker.findOne({ phone });

  if (worker) {
    worker.name = name || worker.name;
    worker.city = city || worker.city;
    worker.workType = workType || worker.workType;
    worker.updatedAt = new Date();
    await worker.save();

    blockchain.registerWorkerOnChain(phone, workType || worker.workType).catch(() => {});

    return { workerId: worker.workerId, isNew: false, worker: docToObject(worker), walletAddress };
  }

  const count = await Worker.countDocuments();
  const seq = String(count + 1).padStart(5, '0');
  const workerId = `WKR-${todayStr().replace(/-/g, '')}-${seq}`;

  worker = await Worker.create({
    workerId,
    phone,
    name: name || 'Unknown',
    city: city || 'Unknown',
    workType: workType || 'general',
    walletAddress,
    workLog: [],
    disputes: []
  });

  blockchain.registerWorkerOnChain(phone, workType || 'general').catch(() => {});

  return { workerId, isNew: true, worker: docToObject(worker), walletAddress };
}

/**
 * Find worker by phone number.
 */
async function findWorkerByPhone(phone) {
  const worker = await Worker.findOne({ phone });
  return worker ? docToObject(worker) : null;
}

/**
 * Get worker by ID.
 */
async function getWorker(workerId) {
  const worker = await Worker.findOne({ workerId });
  return worker ? docToObject(worker) : null;
}

/**
 * Find worker by wallet address (via phone lookup - we'd need address->phone map; use phone for now)
 * Helper: find by walletAddress
 */
async function findWorkerByWalletAddress(address) {
  const worker = await Worker.findOne({ walletAddress: address });
  return worker ? docToObject(worker) : null;
}

// ── Toli Registration (Supervisor flow) ─────────────────────────────

/**
 * Register a toli (gang) of workers. Creates Worker records and Toli mapping.
 * @param {string} supervisorPhone
 * @param {string} toliName
 * @param {Array<{name: string, phone: string}>} workers
 * @param {string} [siteLocation]
 */
async function registerToli(supervisorPhone, toliName, workers, siteLocation = null) {
  const workerPhones = [];
  const results = [];

  for (const w of workers) {
    const phone = (w.phone || '').toString().replace(/\D/g, '');
    if (!phone || phone.length < 10) continue; // Skip workers without valid phone

    const fullPhone = phone.length === 10 ? `+91${phone}` : phone.startsWith('+') ? phone : `+91${phone}`;
    const { workerId, isNew, worker } = await registerWorker(fullPhone, w.name, 'Unknown', 'construction');
    workerPhones.push(worker.phone);
    results.push({ workerId, isNew, worker });
    await Worker.findOneAndUpdate(
      { workerId },
      { supervisorPhone, toliName }
    );
  }

  if (workerPhones.length > 0) {
    await Toli.findOneAndUpdate(
      { toliName, supervisorPhone },
      { toliName, supervisorPhone, workerPhones, siteLocation, updatedAt: new Date() },
      { upsert: true, new: true }
    );
  }

  return { registered: workerPhones.length, workers: results };
}

/**
 * Find workers in a toli.
 * @param {string} toliName
 * @param {string} [supervisorPhone] - If provided, match this supervisor's toli
 */
async function findWorkersByToli(toliName, supervisorPhone = null) {
  const query = { toliName };
  if (supervisorPhone) query.supervisorPhone = supervisorPhone;
  const toli = await Toli.findOne(query).sort({ updatedAt: -1 });
  if (!toli || !toli.workerPhones || toli.workerPhones.length === 0) return [];

  const workers = await Worker.find({ phone: { $in: toli.workerPhones } });
  return workers.map(w => docToObject(w));
}

/**
 * Apply rating to all workers in a toli. Updates chain + MongoDB.
 */
async function applyToliRating(ratingPayload, supervisorPhone = null) {
  const { toliName, skillTag, skillScore, safetyScore } = ratingPayload;
  const workers = await findWorkersByToli(toliName, supervisorPhone);
  const dateStr = todayStr();
  const avgScore = safetyScore != null
    ? Math.round((skillScore + safetyScore) / 2)
    : skillScore;
  const skillTagVal = skillTag || 'General';

  for (const w of workers) {
    await Worker.findByIdAndUpdate(w._id, {
      $push: {
        ratings: {
          skillTag: skillTagVal,
          skillScore,
          safetyScore,
          date: dateStr,
          supervisorPhone,
          toliName
        }
      },
      lastJobDate: new Date(),
      updatedAt: new Date()
    });

    blockchain.issueSkillOnChain(w.phone, skillTagVal).catch(() => {});
    blockchain.logJobOnChain(w.phone, 8, Math.round(avgScore * 10)).then(async (bcResult) => {
      if (bcResult) {
        const profile = await blockchain.getOnChainProfile(w.phone);
        if (profile) {
          const newScore = blockchain.calculateSwarajScore(profile);
          await blockchain.updateScoreOnChain(w.phone, newScore);
        }
      }
    }).catch(() => {});
  }

  return { updated: workers.length };
}

// ── Daily Work Logging ───────────────────────────────────────────────

async function logWork(phone, hours, rate) {
  const worker = await Worker.findOne({ phone });
  if (!worker) return null;

  const earned = hours * rate;
  const entry = {
    date: todayStr(),
    hours,
    rate,
    earned,
    paid: false,
    loggedAt: new Date()
  };

  const workLog = [...(worker.workLog || [])];
  const existingIdx = workLog.findIndex(e => e.date === todayStr());
  if (existingIdx >= 0) {
    workLog[existingIdx] = entry;
  } else {
    workLog.push(entry);
  }

  worker.workLog = workLog;
  worker.lastJobDate = new Date();
  worker.updatedAt = new Date();
  await worker.save();

  blockchain.logJobOnChain(phone, hours, rate).then(async (bcResult) => {
    if (bcResult) {
      const profile = await blockchain.getOnChainProfile(phone);
      if (profile) {
        const newScore = blockchain.calculateSwarajScore(profile);
        await blockchain.updateScoreOnChain(phone, newScore);
      }
    }
  }).catch(() => {});

  return { entry, todayEarning: earned, worker: docToObject(worker) };
}

// ── Wage Dispute ─────────────────────────────────────────────────────

async function createDispute(phone, unpaidDays) {
  const worker = await Worker.findOne({ phone });
  if (!worker) return null;

  const workLog = worker.workLog || [];
  const unpaidEntries = workLog.filter(e => !e.paid);
  let totalDues = 0;
  let avgRate = 0;

  if (unpaidEntries.length > 0) {
    totalDues = unpaidEntries.reduce((sum, e) => sum + e.earned, 0);
    avgRate = Math.round(unpaidEntries.reduce((sum, e) => sum + e.rate, 0) / unpaidEntries.length);
  } else {
    const lastEntry = workLog[workLog.length - 1];
    avgRate = lastEntry ? lastEntry.rate : 500;
    totalDues = unpaidDays * 8 * avgRate;
  }

  if (unpaidDays > unpaidEntries.length) {
    totalDues = unpaidDays * 8 * avgRate;
  }

  const seq = String(await Dispute.countDocuments() + 1).padStart(5, '0');
  const disputeId = `DSP-${todayStr().replace(/-/g, '')}-${seq}`;

  const dispute = await Dispute.create({
    disputeId,
    workerId: worker.workerId,
    workerName: worker.name,
    phone: worker.phone,
    unpaidDays,
    totalDues,
    avgRate,
    status: 'open',
    complaintDraft: buildComplaintDraft(docToObject(worker), unpaidDays, totalDues)
  });

  worker.disputes = [...(worker.disputes || []), disputeId];
  worker.updatedAt = new Date();
  await worker.save();

  blockchain.fileGrievanceOnChain(phone).then(async (bcResult) => {
    if (bcResult) {
      const profile = await blockchain.getOnChainProfile(phone);
      if (profile) {
        const newScore = blockchain.calculateSwarajScore(profile);
        await blockchain.updateScoreOnChain(phone, newScore);
      }
    }
  }).catch(() => {});

  return { dispute: docToObject(dispute), worker: docToObject(worker) };
}

function buildComplaintDraft(worker, unpaidDays, totalDues) {
  return [
    `WAGE DISPUTE COMPLAINT`,
    `Worker: ${worker.name}`,
    `Worker ID: ${worker.workerId}`,
    `Phone: ${worker.phone}`,
    `City: ${worker.city}`,
    `Work Type: ${worker.workType}`,
    `Unpaid Days: ${unpaidDays}`,
    `Total Dues: Rs. ${totalDues}`,
    ``,
    `Yeh complaint darj ki gayi hai ki upar diye gaye`,
    `mazdoor ko ${unpaidDays} dino ka paisa nahi diya gaya.`,
    `Kul baaki rashi: Rs. ${totalDues}.`,
    `Kripya is matter ko jaldi se jaldi solve karein.`
  ].join('\n');
}

// ── Monthly Summary ──────────────────────────────────────────────────

async function getMonthlySummary(phone, month) {
  const worker = await Worker.findOne({ phone });
  if (!worker) return null;

  const mk = month || monthKey();
  const workLog = worker.workLog || [];
  const entries = workLog.filter(e => e.date.startsWith(mk));

  const totalDays = entries.length;
  const totalHours = entries.reduce((s, e) => s + e.hours, 0);
  const totalEarnings = entries.reduce((s, e) => s + e.earned, 0);
  const pendingDues = entries.filter(e => !e.paid).reduce((s, e) => s + e.earned, 0);

  return {
    month: mk,
    totalDays,
    totalHours,
    totalEarnings,
    pendingDues,
    entries,
    worker: docToObject(worker)
  };
}

// ── Entitlement Check ────────────────────────────────────────────────

async function checkEntitlements(phone) {
  const worker = await Worker.findOne({ phone });
  if (!worker) return null;

  const w = docToObject(worker);
  const workType = (w.workType || '').toLowerCase();
  const schemes = [];
  const checklist = [];

  schemes.push({
    name: 'e-Shram Card',
    nameHi: 'e-Shram Card',
    benefit: '2 lakh accidental insurance + pension eligibility',
    benefitHi: '2 lakh durghatna bima aur pension ki yogyata',
    eligible: true
  });
  checklist.push('Aadhaar Card', 'Aadhaar se linked mobile number', 'Bank passbook ya cancelled cheque');

  if (['construction', 'building', 'mason', 'painter', 'plumber', 'electrician', 'nirman', 'mistri', 'rajgir'].includes(workType)) {
    schemes.push({
      name: 'Construction Worker Welfare Board (BOCW)',
      nameHi: 'Nirman Shramik Kalyan Board (BOCW)',
      benefit: 'Education aid, medical, tool kits, housing, pension',
      benefitHi: 'Bachhon ki padhai, medical, tool kits, ghar, pension',
      eligible: true
    });
    checklist.push('90 din ka kaam ka proof', 'Employer/contractor certificate', 'Age proof (18-60)');
  }

  schemes.push({
    name: 'PM Shram Yogi Mandhan Pension',
    nameHi: 'PM Shram Yogi Mandhan Pension',
    benefit: 'Rs 3000/month pension after age 60',
    benefitHi: '60 saal ke baad Rs 3000 mahina pension',
    eligible: true
  });

  schemes.push({
    name: 'Ayushman Bharat (PM-JAY)',
    nameHi: 'Ayushman Bharat (PM-JAY)',
    benefit: 'Rs 5 lakh free treatment per year',
    benefitHi: 'Saal mein Rs 5 lakh tak ka muft ilaj',
    eligible: true
  });

  schemes.push({
    name: 'PDS Ration Card',
    nameHi: 'PDS Ration Card',
    benefit: 'Subsidized food grain monthly',
    benefitHi: 'Riyaayati dar par har mahine anaj',
    eligible: true
  });

  if (['domestic', 'ghar ka kaam', 'housemaid', 'cook', 'cleaner'].includes(workType)) {
    schemes.push({
      name: 'Domestic Worker Welfare Board',
      nameHi: 'Gharelu Kaamgar Kalyan Board',
      benefit: 'Insurance, education aid, pension',
      benefitHi: 'Bima, bachhon ki padhai, pension',
      eligible: true
    });
  }

  return {
    eligible: schemes.length,
    schemes,
    checklist: [...new Set(checklist)],
    worker: w
  };
}

// ── Verification Code (8-char) ─────────────────────────────────────────

/**
 * Generate 8-char verification code for a worker.
 */
async function generateVerificationCode(workerId) {
  const worker = await Worker.findOne({ workerId });
  if (!worker) return null;

  const code = genVerificationCode();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await VerificationCode.create({
    code,
    workerId,
    expiresAt
  });

  return { code, expiresAt, worker: docToObject(worker) };
}

/**
 * Lookup worker by 8-char code. Returns worker + on-chain profile.
 */
async function lookupByCode(code) {
  const normalized = (code || '').toString().trim().toUpperCase();
  if (normalized.length !== 8) return null;

  const vc = await VerificationCode.findOne({ code: normalized, expiresAt: { $gt: new Date() } });
  if (!vc) return null;

  const worker = await Worker.findOne({ workerId: vc.workerId });
  if (!worker) return null;

  const profile = await blockchain.getOnChainProfile(worker.phone);
  const ratings = worker.ratings || [];
  const topSkill = ratings.length > 0
    ? ratings.reduce((a, b) => (a.skillScore > b.skillScore ? a : b), ratings[0])
    : null;
  const avgScore = ratings.length > 0
    ? Math.round(ratings.reduce((s, r) => s + (r.skillScore || 0), 0) / ratings.length)
    : 0;

  return {
    worker: docToObject(worker),
    profile,
    topSkill: topSkill ? topSkill.skillTag : 'General',
    avgSkillScore: avgScore,
    jobsCompleted: profile ? profile.jobsCompleted : 0
  };
}

// ── SMS Formatting ───────────────────────────────────────────────────

async function getSwarajProfile(phone) {
  try {
    const profile = await blockchain.getOnChainProfile(phone);
    if (profile) {
      profile.calculatedScore = blockchain.calculateSwarajScore(profile);
    }
    return profile;
  } catch (err) {
    console.error('[WorkerService] getSwarajProfile error:', err.message);
    return null;
  }
}

function formatWorkLogSMS(entry, worker) {
  return [
    `Kaam ka Record - ${entry.date}`,
    `Worker ID: ${worker.workerId}`,
    `Naam: ${worker.name}`,
    `Ghante: ${entry.hours}`,
    `Rate: Rs. ${entry.rate}/ghanta`,
    `Aaj ki kamai: Rs. ${entry.earned}`,
    `Status: Record ho gaya`
  ].join('\n');
}

function formatSummarySMS(summary) {
  return [
    `Mahine ka Hisaab - ${summary.month}`,
    `Worker ID: ${summary.worker.workerId}`,
    `Naam: ${summary.worker.name}`,
    `Kul din kaam kiya: ${summary.totalDays}`,
    `Kul ghante: ${summary.totalHours}`,
    `Kul kamai: Rs. ${summary.totalEarnings}`,
    `Baaki paisa: Rs. ${summary.pendingDues}`,
  ].join('\n');
}

function formatEntitlementSMS(result) {
  let msg = `Yojana Jaankari - ${result.worker.name}\n`;
  msg += `Worker ID: ${result.worker.workerId}\n\n`;
  msg += `Aap ${result.eligible} yojanaon ke liye eligible hain:\n`;
  result.schemes.forEach((s, i) => {
    msg += `${i + 1}. ${s.nameHi} - ${s.benefitHi}\n`;
  });
  if (result.checklist.length > 0) {
    msg += `\nZaroori Documents:\n`;
    result.checklist.forEach((d, i) => {
      msg += `${i + 1}. ${d}\n`;
    });
  }
  return msg;
}

// Sync wrappers for legacy callers (worker.js routes use sync)
// Export sync versions that return promises - callers must await
module.exports = {
  registerWorker,
  findWorkerByPhone,
  findWorkerByWalletAddress,
  getWorker,
  registerToli,
  findWorkersByToli,
  applyToliRating,
  logWork,
  createDispute,
  getMonthlySummary,
  checkEntitlements,
  generateVerificationCode,
  lookupByCode,
  getSwarajProfile,
  formatWorkLogSMS,
  formatSummarySMS,
  formatEntitlementSMS,
  buildComplaintDraft,
  blockchain
};
