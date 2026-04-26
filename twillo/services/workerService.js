/**
 * Worker Service (file-based)
 * Manages worker profiles, daily work logs, wage disputes, and monthly summaries.
 * Persists data to data/workers.json (file-based; swap for DB in production).
 */

const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, '..', 'data', 'workers.json');
const workerSchemesPath = path.join(__dirname, '..', 'data', 'worker_schemes.json');

let workerSchemesData = {};
try {
  workerSchemesData = JSON.parse(fs.readFileSync(workerSchemesPath, 'utf-8'));
} catch (err) {
  // If the schemes file doesn't exist, leave workerSchemesData empty and functions will fallback.
  workerSchemesData = {};
}

// ── Helpers ──────────────────────────────────────────────────────────

function loadDB() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const db = JSON.parse(raw);
    // ensure structure
    db.workers = db.workers || {};
    db.disputes = db.disputes || {};
    db.counters = db.counters || { workerSeq: 0, disputeSeq: 0 };
    return db;
  } catch {
    return { workers: {}, disputes: {}, counters: { workerSeq: 0, disputeSeq: 0 } };
  }
}

function saveDB(db) {
  // ensure directory exists
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function monthKeyFromDateString(ds) {
  // ds: 'YYYY-MM-DD' -> 'YYYY-MM'
  return ds.slice(0, 7);
}

function monthKeyNow() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// ── City & Occupation Resolvers ─────────────────────────────────────

const OCCUPATION_MAP = {
  construction: 'Building and Construction Worker',
  street_vendor: 'Street Vendor / Hawker',
  domestic: 'Domestic Worker / Household Help',
  transport: 'Auto/Rickshaw/Taxi Driver',
  agriculture: 'Agricultural Labourer',
  fishing: 'Fisherman / Fish Worker',
  manufacturing: 'Beedi / Tendu / Salt Worker',
  gig: 'Gig / Platform Worker',
  other: 'Other Unorganized Worker'
};

function resolveCityCode(spokenCity) {
  if (!spokenCity) return { code: 'UNK', city: spokenCity || 'Unknown', district: 'Unknown' };
  try {
    const key = spokenCity.toLowerCase().trim();
    const cities = workerSchemesData.maharashtra_cities || {};
    if (cities[key]) {
      return { code: cities[key].code, city: key.charAt(0).toUpperCase() + key.slice(1), district: cities[key].district };
    }
    for (const [name, info] of Object.entries(cities)) {
      if (key.includes(name) || name.includes(key)) {
        return { code: info.code, city: name.charAt(0).toUpperCase() + name.slice(1), district: info.district };
      }
    }
  } catch (e) {
    // ignore and fallback
  }
  return { code: 'UNK', city: spokenCity, district: 'Unknown' };
}

function resolveWorkType(spoken) {
  if (!spoken) return { key: 'other', label: OCCUPATION_MAP.other };
  const text = spoken.toLowerCase();
  const keywords = {
    construction: ['construction', 'mazdoor', 'building', 'mason', 'plumber', 'electrician', 'painter', 'rajmistri', 'labour', 'majdoor', 'cement', 'gitti', 'nirman'],
    street_vendor: ['vendor', 'hawker', 'feriwala', 'thela', 'stall', 'paan', 'chai'],
    domestic: ['domestic', 'ghar ka kaam', 'bai', 'maid', 'cook', 'kaamwali', 'safai'],
    transport: ['driver', 'auto', 'rickshaw', 'taxi', 'cab', 'truck', 'tempo', 'gaadi'],
    agriculture: ['kheti', 'khet', 'farming', 'agriculture', 'mazdoori', 'khet mazdoor'],
    fishing: ['machhi', 'fish', 'machhali', 'machhiwala', 'fisherman'],
    manufacturing: ['beedi', 'tendu', 'salt', 'namak', 'factory'],
    gig: ['delivery', 'swiggy', 'zomato', 'uber', 'ola', 'rapido', 'dunzo', 'app']
  };
  for (const [type, kws] of Object.entries(keywords)) {
    if (kws.some(k => text.includes(k))) {
      return { key: type, label: OCCUPATION_MAP[type] };
    }
  }
  return { key: 'other', label: OCCUPATION_MAP.other };
}

// ── ID Generators (file-based) ──────────────────────────────────────

function generateWorkerId(db, cityCode) {
  db.counters.workerSeq += 1;
  const seq = String(db.counters.workerSeq).padStart(5, '0');
  const ds = todayStr().replace(/-/g, '');
  const cc = cityCode || 'UNK';
  return `WKR-${cc}-${ds}-${seq}`;
}

function generateDisputeId(db) {
  db.counters.disputeSeq += 1;
  const seq = String(db.counters.disputeSeq).padStart(5, '0');
  const ds = todayStr().replace(/-/g, '');
  return `DSP-${ds}-${seq}`;
}

// ── Worker CRUD ──────────────────────────────────────────────────────

/**
 * Register a new worker (identified by phone number).
 * Accepts either positional args or an object.
 */
function registerWorker({ name, phone, city, workType, age, aadhaarLast4 } = {}) {
  if (!phone) return { created: false, reason: 'missing_phone' };

  const db = loadDB();
  const existing = Object.values(db.workers).find(w => w.phone === phone);
  if (existing) {
    // Update profile
    existing.name = name || existing.name;
    existing.city = city || existing.city;
    const occ = resolveWorkType(workType || existing.workType);
    existing.workType = occ.key || existing.workType;
    existing.workTypeLabel = occ.label || existing.workTypeLabel;
    existing.age = (age !== undefined) ? parseInt(age, 10) : existing.age;
    existing.aadhaarLast4 = aadhaarLast4 || existing.aadhaarLast4 || null;
    existing.updatedAt = new Date().toISOString();
    saveDB(db);
    return { created: false, worker: existing, reason: 'already_registered' };
  }

  const cityInfo = resolveCityCode(city);
  const occInfo = resolveWorkType(workType);

  const workerId = generateWorkerId(db, cityInfo.code);

  const worker = {
    workerId,
    phone,
    name: name || 'Unknown',
    city: cityInfo.city || (city || 'Unknown'),
    district: cityInfo.district || 'Unknown',
    cityCode: cityInfo.code || 'UNK',
    workType: occInfo.key || 'other',
    workTypeLabel: occInfo.label || OCCUPATION_MAP.other,
    age: parseInt(age, 10) || 0,
    aadhaarLast4: aadhaarLast4 || null,
    registeredAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    workLog: [],     // simple daily logs {date, hours, rate, earned, paid, loggedAt}
    ledger: [],      // alternate ledger entries (keeps parity)
    disputes: [],    // disputeIds
    pendingDues: 0,
    totalDaysWorked: 0,
    totalEarnings: 0
  };

  db.workers[workerId] = worker;
  saveDB(db);

  return { created: true, worker };
}

/**
 * Find worker by phone number.
 */
function findWorkerByPhone(phone) {
  if (!phone) return null;
  const db = loadDB();
  return Object.values(db.workers).find(w => w.phone === phone) || null;
}

/**
 * Get worker by ID.
 */
function getWorker(workerId) {
  if (!workerId) return null;
  const db = loadDB();
  return db.workers[workerId] || null;
}

function getAllWorkers() {
  const db = loadDB();
  return Object.values(db.workers);
}

function getWorkerById(id) {
  const db = loadDB();
  return db.workers[id] || null;
}

function getOpenDisputes() {
  const db = loadDB();
  return Object.values(db.disputes).filter(d => d.status === 'open');
}

// ── Daily Work Logging ───────────────────────────────────────────────

/**
 * Log daily work entry.
 * @param {string} phone   - Worker phone
 * @param {number} hours   - Hours worked today
 * @param {number} rate    - Hourly wage rate (or daily depending)
 * @returns {Object|null}  - { entry, todayEarning, worker } or null
 */
function logWork(phone, hours, rate) {
  const db = loadDB();
  const worker = Object.values(db.workers).find(w => w.phone === phone);
  if (!worker) return null;

  const h = Math.min(Math.max(Number(hours) || 0, 0), 24);
  const r = Math.max(Number(rate) || 0, 0);

  const earned = Math.round(h * r);

  const entry = {
    date: todayStr(),
    hours: h,
    rate: r,
    earned,
    paid: false,
    loggedAt: new Date().toISOString()
  };

  const today = todayStr();
  const existingIdx = worker.workLog.findIndex(e => e.date === today);
  if (existingIdx >= 0) {
    worker.workLog[existingIdx] = entry;
  } else {
    worker.workLog.push(entry);
  }

  // Also maintain ledger for compatibility
  const ledgerExistingIdx = worker.ledger.findIndex(e => e.date === today);
  const ledgerEntry = {
    date: today,
    hours: h,
    dailyRate: Math.round(r * 8), // if rate was hourly, convert to "daily" for ledger consistency
    earnings: earned,
    workDescription: null,
    employerName: null,
    siteLocation: null,
    loggedVia: 'voice_call',
    loggedAt: new Date().toISOString()
  };
  if (ledgerExistingIdx >= 0) worker.ledger[ledgerExistingIdx] = ledgerEntry;
  else worker.ledger.push(ledgerEntry);

  // update totals
  worker.totalDaysWorked = worker.ledger.length;
  worker.totalEarnings = worker.ledger.reduce((s, e) => s + (e.earnings || 0), 0);
  worker.updatedAt = new Date().toISOString();

  saveDB(db);
  return { entry, todayEarning: earned, worker };
}

// ── Dispute ──────────────────────────────────────────────────────────

/**
 * Create a wage dispute record (file-based).
 * @param {string} phone      - Worker phone
 * @param {number} unpaidDays - Number of unpaid days claimed
 * @returns {Object|null}     - { dispute, worker } or null
 */
function createDispute(phone, unpaidDays) {
  const db = loadDB();
  const worker = Object.values(db.workers).find(w => w.phone === phone);
  if (!worker) return null;

  const unpaidEntries = worker.workLog.filter(e => !e.paid);
  let totalDues = 0;
  let avgRate = 0;

  if (unpaidEntries.length > 0) {
    totalDues = unpaidEntries.reduce((sum, e) => sum + (e.earned || 0), 0);
    avgRate = Math.round(unpaidEntries.reduce((sum, e) => sum + (e.rate || 0), 0) / unpaidEntries.length);
  } else {
    const lastEntry = worker.workLog[worker.workLog.length - 1];
    avgRate = lastEntry ? lastEntry.rate : 500;
    totalDues = (Number(unpaidDays) || 0) * 8 * avgRate;
  }

  if (unpaidDays > unpaidEntries.length) {
    totalDues = unpaidDays * 8 * avgRate;
  }

  const disputeId = generateDisputeId(db);
  const dispute = {
    disputeId,
    workerId: worker.workerId,
    workerName: worker.name,
    phone: worker.phone,
    unpaidDays: Number(unpaidDays) || 0,
    totalDues,
    avgRate,
    status: 'open',
    createdAt: new Date().toISOString(),
    complaintDraft: buildComplaintDraft(worker, unpaidDays, totalDues)
  };

  worker.disputes.push(disputeId);
  db.disputes[disputeId] = dispute;
  worker.pendingDues = (worker.pendingDues || 0) + totalDues;
  worker.updatedAt = new Date().toISOString();

  saveDB(db);
  return { dispute, worker };
}

// ── Monthly Summary ──────────────────────────────────────────────────

/**
 * Get monthly work summary for a worker.
 * @param {string} phone - Worker phone
 * @param {number} month - 0-based month index (0 = Jan) OR string 'YYYY-MM' (optional)
 * @param {number} year  - full year (optional)
 * @returns {Object|null}
 */
function getMonthlySummary(phone, month, year) {
  const db = loadDB();
  const worker = Object.values(db.workers).find(w => w.phone === phone);
  if (!worker) return null;

  let m, y;
  if (typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)) {
    [y, m] = month.split('-').map(Number);
    m = m - 1; // convert to 0-based
  } else {
    const now = new Date();
    m = (typeof month === 'number') ? month : now.getMonth();
    y = (typeof year === 'number') ? year : now.getFullYear();
  }

  const monthEntries = worker.workLog.filter(e => {
    const d = new Date(e.date);
    return d.getMonth() === m && d.getFullYear() === y;
  });

  if (monthEntries.length === 0) {
    return {
      workerId: worker.workerId,
      workerName: worker.name,
      phone: worker.phone,
      month: m,
      year: y,
      monthName: new Date(y, m).toLocaleString('en-IN', { month: 'long' }),
      totalDaysWorked: 0,
      totalHours: 0,
      totalEarnings: 0,
      pendingDues: worker.pendingDues || 0,
      highestDailyEarning: 0,
      lowestDailyEarning: 0,
      averageDailyEarning: 0,
      entries: [],
      generatedAt: new Date().toISOString()
    };
  }

  const totalHours = monthEntries.reduce((s, e) => s + (e.hours || 0), 0);
  const earnings = monthEntries.map(e => e.earned || 0);

  return {
    workerId: worker.workerId,
    workerName: worker.name,
    phone: worker.phone,
    month: m,
    year: y,
    monthName: new Date(y, m).toLocaleString('en-IN', { month: 'long' }),
    totalDaysWorked: monthEntries.length,
    totalHours,
    totalEarnings: earnings.reduce((a, b) => a + b, 0),
    pendingDues: worker.pendingDues || 0,
    netReceived: earnings.reduce((a, b) => a + b, 0) - (worker.pendingDues || 0),
    highestDailyEarning: Math.max(...earnings),
    lowestDailyEarning: Math.min(...earnings),
    averageDailyEarning: Math.round(earnings.reduce((a, b) => a + b, 0) / earnings.length),
    employers: [...new Set((worker.ledger || []).map(e => e.employerName).filter(Boolean))],
    sites: [...new Set((worker.ledger || []).map(e => e.siteLocation).filter(Boolean))],
    entries: monthEntries,
    generatedAt: new Date().toISOString()
  };
}

// ── Entitlement Check ────────────────────────────────────────────────

/**
 * Check welfare scheme entitlements based on worker profile.
 * Returns a simple list using worker_schemes.json if available; otherwise returns a default list.
 */
function checkEntitlements(phone) {
  const db = loadDB();
  const worker = Object.values(db.workers).find(w => w.phone === phone);
  if (!worker) return null;

  const workType = (worker.workType || '').toLowerCase();
  const schemes = [];
  const checklist = [];

  // If workerSchemesData has entitlement_matrix, use a simple filter
  try {
    if (workerSchemesData && Array.isArray(workerSchemesData.entitlement_matrix)) {
      const matrix = workerSchemesData.entitlement_matrix;
      for (const s of matrix) {
        const criteria = s.criteria || {};
        let ok = true;
        if (criteria.age_min !== undefined && worker.age < criteria.age_min) ok = false;
        if (criteria.age_max !== undefined && worker.age > criteria.age_max) ok = false;
        if (criteria.work_types && !criteria.work_types.includes(worker.workType)) ok = false;
        if (ok) {
          schemes.push({
            name: s.name,
            nameHi: s.name_hi || s.name,
            benefit: s.benefit || '',
            helpline: s.helpline || null
          });
        }
      }
    }
  } catch (e) {
    // ignore and fallback to defaults below
  }

  // Fallback/default schemes (useful if no schemes file)
  if (schemes.length === 0) {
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
  }

  return {
    eligible: schemes.length,
    schemes,
    checklist: [...new Set(checklist)],
    worker
  };
}

// ── SMS / Text Formatters ────────────────────────────────────────────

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
    msg += `${i + 1}. ${s.nameHi || s.name} - ${s.benefitHi || s.benefit}\n`;
  });
  if (result.checklist.length > 0) {
    msg += `\nZaroori Documents:\n`;
    result.checklist.forEach((d, i) => {
      msg += `${i + 1}. ${d}\n`;
    });
  }
  return msg;
}

// ── Complaint Draft Builder ──────────────────────────────────────────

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
    `Date Filed: ${todayStr()}`,
    ``,
    `Yeh complaint darj ki gayi hai ki upar diye gaye`,
    `mazdoor ko ${unpaidDays} dino ka paisa nahi diya gaya.`,
    `Kul baaki rashi: Rs. ${totalDues}.`,
    `Kripya is matter ko jaldi se jaldi solve karein.`
  ].join('\n');
}

// ── Export ───────────────────────────────────────────────────────────

module.exports = {
  registerWorker,
  findWorkerByPhone,
  getWorker,
  getAllWorkers,
  getWorkerById,
  getOpenDisputes,
  logWork,
  createDispute,
  getMonthlySummary,
  checkEntitlements,
  formatWorkLogSMS,
  formatSummarySMS,
  formatEntitlementSMS,
  buildComplaintDraft,
  resolveCityCode,
  resolveWorkType,
  OCCUPATION_MAP
};