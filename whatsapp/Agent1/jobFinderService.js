/**
 * Agent 1: Kaam Dhundo (Job Finder) — Core Service
 *
 * Handles two roles:
 *   Contractor → Creates job openings, auto-matches workers, sends notifications
 *   Worker     → Searches available jobs, applies, gets matched
 *
 * Fairness queue: Workers who haven't worked recently get priority (lastJobDate ASC).
 * Swaraj Score acts as tie-breaker (higher score → higher priority).
 */

const Worker = require('../models/Worker');
const Job = require('../models/Job');
const blockchain = require('../services/blockchainService');
const { normalizeSkill, normalizeCity, getWageTier } = require('./constants');

// ── Helpers ──────────────────────────────────────────────────────────

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// =====================================================================
// WORKER SIDE: Search & Apply
// =====================================================================

/**
 * Search for active jobs matching city and/or skill.
 * Returns top 5 open jobs with available spots.
 */
async function searchJobs({ city, skill, limit = 5 }) {
  const query = { status: 'active' };

  if (city) {
    query.city = new RegExp(normalizeCity(city) || city, 'i');
  }
  if (skill) {
    query.skill = new RegExp(normalizeSkill(skill) || skill, 'i');
  }

  const jobs = await Job.find(query)
    .sort({ createdAt: -1 })
    .limit(limit * 2) // Fetch extra to filter out filled ones
    .lean();

  // Filter to jobs with remaining spots
  const available = jobs
    .filter(j => {
      const accepted = j.workers.filter(w => w.status !== 'rejected').length;
      return accepted < j.count;
    })
    .slice(0, limit);

  return available.map(j => {
    const accepted = j.workers.filter(w => w.status !== 'rejected').length;
    return {
      jobId: j._id.toString(),
      city: j.city,
      skill: j.skill,
      budget: j.budget,
      totalSlots: j.count,
      filledSlots: accepted,
      remainingSlots: j.count - accepted,
      jobDate: j.jobDate || 'TBD',
      createdAt: j.createdAt
    };
  });
}

/**
 * Worker applies to a job.
 * @returns {{ success, message, job }}
 */
async function applyToJob(phone, jobId) {
  const worker = await Worker.findOne({ phone }).lean();
  if (!worker) {
    return { success: false, message: 'Aapka registration nahi mila. Pehle registration karein.' };
  }

  const job = await Job.findById(jobId);
  if (!job || job.status !== 'active') {
    return { success: false, message: 'Yeh job ab uplabdh nahi hai.' };
  }

  // Check if already applied
  const alreadyApplied = job.workers.some(w => w.phone === phone);
  if (alreadyApplied) {
    return { success: false, message: 'Aap pehle se is job ke liye apply kar chuke hain.' };
  }

  // Check if slots available
  const accepted = job.workers.filter(w => w.status !== 'rejected').length;
  if (accepted >= job.count) {
    return { success: false, message: 'Is job mein jagah nahi bachi. Doosri job dekhein.' };
  }

  // Add worker to the job
  job.workers.push({
    workerId: worker.workerId,
    phone: worker.phone,
    name: worker.name,
    status: 'pending',
    notifiedAt: new Date()
  });
  await job.save();

  // Update worker's lastJobDate 
  await Worker.findOneAndUpdate({ phone }, { lastJobDate: new Date() });

  return {
    success: true,
    message: `Apply ho gaya! Contractor ko notify kar diya gaya hai.`,
    job: {
      city: job.city,
      skill: job.skill,
      budget: job.budget,
      jobDate: job.jobDate
    }
  };
}

/**
 * Get personalized job recommendations for a worker
 * based on their city, workType, and skills from ratings.
 */
async function getRecommendations(phone) {
  const worker = await Worker.findOne({ phone }).lean();
  if (!worker) return [];

  // Collect all skill tags from ratings
  const skills = new Set();
  skills.add(worker.workType || 'general');
  (worker.ratings || []).forEach(r => {
    if (r.skillTag) skills.add(r.skillTag);
  });

  const skillRegexes = Array.from(skills).map(s => new RegExp(s, 'i'));

  const jobs = await Job.find({
    status: 'active',
    city: new RegExp(worker.city || '', 'i'),
    $or: [
      { skill: { $in: skillRegexes } },
      { city: new RegExp(worker.city || '', 'i') }
    ]
  })
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  // Filter to jobs with remaining spots and where worker hasn't applied
  return jobs
    .filter(j => {
      const accepted = j.workers.filter(w => w.status !== 'rejected').length;
      const alreadyApplied = j.workers.some(w => w.phone === phone);
      return accepted < j.count && !alreadyApplied;
    })
    .slice(0, 5)
    .map(j => {
      const accepted = j.workers.filter(w => w.status !== 'rejected').length;
      return {
        jobId: j._id.toString(),
        city: j.city,
        skill: j.skill,
        budget: j.budget,
        totalSlots: j.count,
        remainingSlots: j.count - accepted,
        jobDate: j.jobDate || 'TBD'
      };
    });
}

// =====================================================================
// CONTRACTOR SIDE: Create Demand & Auto-Match
// =====================================================================

/**
 * Create a new job demand, auto-match workers from fairness queue,
 * and return the list of matched workers.
 * 
 * Fairness queue logic:
 *   1. Filter by city + skill match
 *   2. Sort by lastJobDate ASC (least recently worked first)
 *   3. Then by swarajScore DESC (higher score gets priority among equals)
 *   4. Select top N workers
 */
async function createDemand({ contractorPhone, city, skill, count, budget, jobDate }) {
  const normalizedCity = normalizeCity(city) || city;
  const normalizedSkill = normalizeSkill(skill) || skill;
  const resolvedDate = jobDate || todayStr();
  const workerCount = count || 5;
  const dailyBudget = budget || 0;

  // Find matching workers via fairness queue
  const skillRegex = new RegExp(normalizedSkill, 'i');
  const cityRegex = new RegExp(normalizedCity, 'i');

  const candidates = await Worker.find({
    city: cityRegex,
    $or: [
      { 'ratings.skillTag': skillRegex },
      { workType: skillRegex }
    ]
  })
    .sort({ lastJobDate: 1, swarajScore: -1 }) // Fairness queue
    .limit(workerCount * 2)
    .lean();

  const selected = candidates.slice(0, workerCount).map(w => ({
    workerId: w.workerId,
    phone: w.phone,
    name: w.name,
    status: 'pending'
  }));

  // Create job record
  const job = await Job.create({
    contractorId: contractorPhone,
    city: normalizedCity,
    skill: normalizedSkill,
    budget: dailyBudget,
    count: selected.length || workerCount,
    workers: selected,
    status: 'active',
    jobDate: resolvedDate
  });

  // Get enriched worker info for contractor's confirmation
  const enrichedWorkers = [];
  for (const w of selected) {
    let score = 500;
    try {
      const profile = await blockchain.getOnChainProfile(w.phone);
      if (profile) score = profile.swarajScore;
    } catch (_) {}

    const tier = getWageTier(score);
    enrichedWorkers.push({
      ...w,
      swarajScore: score,
      wageTier: tier.label,
      wageRange: tier.range
    });
  }

  return {
    job: {
      jobId: job._id.toString(),
      city: normalizedCity,
      skill: normalizedSkill,
      budget: dailyBudget,
      count: selected.length,
      jobDate: resolvedDate
    },
    workers: enrichedWorkers,
    totalCandidates: candidates.length
  };
}

/**
 * Send WhatsApp notifications to matched workers.
 * Returns the number of notifications sent.
 */
function notifyMatchedWorkers(workers, jobDetails, sendWhatsAppFn) {
  if (!sendWhatsAppFn || !workers || workers.length === 0) return 0;

  let sent = 0;
  for (const w of workers) {
    const msg = `🔔 *Naukri Alert!*\n\n` +
      `📍 ${jobDetails.city} mein ${jobDetails.skill} ka kaam\n` +
      `📅 Date: ${jobDetails.jobDate}\n` +
      `💰 Rate: Rs ${jobDetails.budget || 'TBD'}/din\n\n` +
      `Jaane ke liye *YES* bhejein.`;

    try {
      sendWhatsAppFn(w.phone, msg);
      sent++;
    } catch (_) {}
  }
  return sent;
}

/**
 * Get jobs posted by a specific contractor.
 */
async function getContractorJobs(contractorPhone, limit = 5) {
  const jobs = await Job.find({ contractorId: contractorPhone })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return jobs.map(j => {
    const accepted = j.workers.filter(w => w.status === 'accepted' || w.status === 'aadhaar_verified').length;
    const pending = j.workers.filter(w => w.status === 'pending').length;
    return {
      jobId: j._id.toString(),
      city: j.city,
      skill: j.skill,
      budget: j.budget,
      totalSlots: j.count,
      accepted,
      pending,
      status: j.status,
      jobDate: j.jobDate,
      createdAt: j.createdAt
    };
  });
}

module.exports = {
  searchJobs,
  applyToJob,
  getRecommendations,
  createDemand,
  notifyMatchedWorkers,
  getContractorJobs
};
