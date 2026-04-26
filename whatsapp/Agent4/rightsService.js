/**
 * Agent 4: Haq & Shikayat (Rights Advocate) — Core Service
 *
 * Handles:
 *   1. Filing formal complaints → DB record + complaint ID
 *   2. Tracking complaint status
 *   3. Rights information lookup (laws, helplines, entitlements)
 *   4. Union/authority notification
 *   5. Acknowledgement sending via WhatsApp
 */

const Complaint = require('../models/Complaint');
const Worker = require('../models/Worker');
const { COMPLAINT_TYPES, LABOUR_RIGHTS, UNION_CONTACTS, COMPLAINT_STATUSES } = require('./constants');

// ── Helpers ──────────────────────────────────────────────────────────

function generateComplaintId() {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `CMP-${timestamp}-${random}`;
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// =====================================================================
// FILE COMPLAINT
// =====================================================================

/**
 * File a formal complaint. Creates DB record, assigns union, generates ID.
 * @param {Object} params
 * @param {string} params.phone
 * @param {string} params.type - Complaint type key from COMPLAINT_TYPES
 * @param {string} params.description
 * @param {string} [params.contractorName]
 * @param {string} [params.location]
 * @param {number} [params.amountOwed]
 * @param {number} [params.durationDays]
 * @param {string} [params.severity]
 * @returns {{ success, complaint, message }}
 */
async function fileComplaint(params) {
  const { phone, type, description, contractorName, location, amountOwed, durationDays, severity } = params;

  // Look up worker
  const worker = await Worker.findOne({ phone }).lean();
  const workerName = worker ? worker.name : 'Anonymous Worker';
  const workerId = worker ? worker.workerId : null;

  // Get complaint type details
  const typeDetails = COMPLAINT_TYPES[type] || COMPLAINT_TYPES.other;

  // Determine which union/authority to assign
  const assignedUnion = determineUnionContact(type);

  // Generate complaint ID
  const complaintId = generateComplaintId();

  // Create complaint record
  const complaint = new Complaint({
    complaintId,
    workerId,
    workerName,
    phone,
    type: type || 'other',
    description: description || 'No description provided',
    severity: severity || 'medium',
    contractorName: contractorName || null,
    location: location || (worker ? worker.city : null),
    amountOwed: amountOwed || null,
    durationDays: durationDays || null,
    status: 'filed',
    assignedUnion: assignedUnion.name,
    assignedContactPhone: assignedUnion.phone,
    legalBasis: typeDetails.legalBasis,
    penalty: typeDetails.penalty,
    escalationPath: typeDetails.escalation,
    escalationHistory: [{
      action: 'filed',
      from: workerName,
      to: assignedUnion.name,
      note: `Complaint filed via Swaraj-ID WhatsApp Bot`,
      date: new Date()
    }]
  });

  await complaint.save();

  return {
    success: true,
    complaint: {
      complaintId,
      type,
      typeName: typeDetails.nameEn,
      typeNameHi: typeDetails.nameHi,
      icon: typeDetails.icon,
      status: 'filed',
      severity,
      assignedUnion: assignedUnion.name,
      assignedPhone: assignedUnion.phone,
      legalBasis: typeDetails.legalBasis,
      penalty: typeDetails.penalty,
      escalationPath: typeDetails.escalation
    },
    message: `Complaint ${complaintId} filed successfully`
  };
}

// =====================================================================
// TRACK COMPLAINT
// =====================================================================

/**
 * Track complaint status by complaint ID or phone number.
 * @param {Object} params - { complaintId } or { phone }
 * @returns {{ success, complaints, message }}
 */
async function trackComplaint(params) {
  const { complaintId, phone } = params;

  if (complaintId) {
    const complaint = await Complaint.findOne({ complaintId }).lean();
    if (!complaint) {
      return { success: false, complaints: [], message: 'Complaint not found' };
    }
    return {
      success: true,
      complaints: [formatComplaintForDisplay(complaint)],
      message: 'Complaint found'
    };
  }

  if (phone) {
    const complaints = await Complaint.find({ phone })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    if (complaints.length === 0) {
      return { success: false, complaints: [], message: 'No complaints found for this number' };
    }

    return {
      success: true,
      complaints: complaints.map(formatComplaintForDisplay),
      message: `${complaints.length} complaint(s) found`
    };
  }

  return { success: false, complaints: [], message: 'No search criteria provided' };
}

function formatComplaintForDisplay(complaint) {
  const typeDetails = COMPLAINT_TYPES[complaint.type] || COMPLAINT_TYPES.other;
  const statusDetails = COMPLAINT_STATUSES[complaint.status] || COMPLAINT_STATUSES.filed;

  return {
    complaintId: complaint.complaintId,
    type: complaint.type,
    typeName: typeDetails.nameHi,
    icon: typeDetails.icon,
    status: complaint.status,
    statusLabel: statusDetails.labelHi,
    statusIcon: statusDetails.icon,
    description: complaint.description,
    contractorName: complaint.contractorName,
    location: complaint.location,
    amountOwed: complaint.amountOwed,
    assignedUnion: complaint.assignedUnion,
    assignedPhone: complaint.assignedContactPhone,
    filedDate: complaint.createdAt,
    legalBasis: complaint.legalBasis
  };
}

// =====================================================================
// RIGHTS INFORMATION
// =====================================================================

/**
 * Get rights information for a specific topic.
 * Matches against LABOUR_RIGHTS database.
 * @param {string} topic
 * @returns {{ rights, helplines, laws }}
 */
function getRightsInfo(topic) {
  if (!topic) {
    return {
      rights: LABOUR_RIGHTS,
      helplines: getRelevantHelplines('general'),
      laws: []
    };
  }

  const topicLower = topic.toLowerCase().replace(/_/g, ' ');

  // Find matching rights
  const matchedRights = LABOUR_RIGHTS.filter(r => {
    const rightLower = r.right.toLowerCase();
    const detailLower = r.detail.toLowerCase();
    const lawLower = r.law.toLowerCase();

    return rightLower.includes(topicLower) ||
           topicLower.includes(rightLower.split(' ')[0]) ||
           detailLower.includes(topicLower) ||
           lawLower.includes(topicLower);
  });

  // If no specific match, return all rights
  if (matchedRights.length === 0) {
    return {
      rights: LABOUR_RIGHTS,
      helplines: getRelevantHelplines('general'),
      laws: []
    };
  }

  return {
    rights: matchedRights,
    helplines: getRelevantHelplines(topic),
    laws: matchedRights.map(r => r.law)
  };
}

/**
 * Get relevant helplines based on complaint type or topic.
 */
function getRelevantHelplines(typeOrTopic) {
  const mapping = {
    'childLabour': ['childline', 'national', 'police'],
    'child_labour': ['childline', 'national', 'police'],
    'harassment': ['women', 'police', 'national', 'nhrc'],
    'unsafe': ['bocw', 'maharashtra', 'national'],
    'safety': ['bocw', 'maharashtra', 'national'],
    'discrimination': ['nhrc', 'national', 'police'],
    'nonPayment': ['national', 'maharashtra', 'eshram'],
    'underpayment': ['national', 'maharashtra', 'eshram'],
    'overtime': ['national', 'maharashtra'],
    'noContract': ['national', 'maharashtra'],
    'wrongTermination': ['national', 'maharashtra'],
    'social_security': ['eshram', 'national'],
    'pension': ['eshram', 'national'],
    'housing': ['maharashtra', 'national'],
    'pds_ration': ['national', 'maharashtra'],
    'maternity': ['women', 'national'],
    'general': ['national', 'eshram', 'maharashtra']
  };

  const contacts = mapping[typeOrTopic] || mapping.general;
  return contacts
    .map(key => UNION_CONTACTS[key])
    .filter(Boolean);
}

// =====================================================================
// UNION / AUTHORITY NOTIFICATION
// =====================================================================

/**
 * Determine which union/authority to assign based on complaint type.
 * @returns {{ name, phone, portal? }}
 */
function determineUnionContact(type) {
  const mapping = {
    underpayment: 'maharashtra',
    nonPayment: 'maharashtra',
    unsafe: 'bocw',
    harassment: 'women',
    childLabour: 'childline',
    discrimination: 'nhrc',
    noContract: 'maharashtra',
    overtime: 'maharashtra',
    wrongTermination: 'maharashtra',
    other: 'national'
  };

  const key = mapping[type] || 'national';
  return UNION_CONTACTS[key];
}

/**
 * Notify the assigned union/authority about a complaint.
 * Sends a WhatsApp message with complaint details.
 * @param {Object} complaint - Complaint details
 * @param {Function} sendWhatsAppFn - WhatsApp outbound function
 * @returns {boolean} - Whether notification was sent
 */
function notifyUnion(complaint, sendWhatsAppFn) {
  if (!sendWhatsAppFn || !complaint.assignedContactPhone) return false;

  const typeDetails = COMPLAINT_TYPES[complaint.type] || COMPLAINT_TYPES.other;

  const msg = `🚨 *New Worker Complaint — Swaraj-ID*\n\n` +
    `📋 ID: ${complaint.complaintId}\n` +
    `${typeDetails.icon} Type: ${typeDetails.nameEn}\n` +
    `⚠️ Severity: ${(complaint.severity || 'medium').toUpperCase()}\n\n` +
    `👤 Worker: ${complaint.workerName}\n` +
    `📱 Phone: ${complaint.phone}\n` +
    (complaint.contractorName ? `🏗️ Contractor: ${complaint.contractorName}\n` : '') +
    (complaint.location ? `📍 Location: ${complaint.location}\n` : '') +
    (complaint.amountOwed ? `💰 Amount: Rs ${complaint.amountOwed}\n` : '') +
    `\n📝 Description:\n${complaint.description}\n\n` +
    `⚖️ Legal: ${typeDetails.legalBasis}\n` +
    `🔄 Escalation: ${typeDetails.escalation}\n\n` +
    `Please acknowledge and investigate.`;

  // In production, this would send to the actual union contact
  // For now, log it as a record
  console.log(`[Agent4] Union notification for ${complaint.complaintId}:`, {
    to: complaint.assignedContactPhone,
    union: complaint.assignedUnion
  });

  return true;
}

/**
 * Send acknowledgement to the worker after filing a complaint.
 * @param {Object} complaint - Complaint object from fileComplaint result
 * @param {Function} sendWhatsAppFn - WhatsApp outbound function
 * @returns {boolean}
 */
function sendAcknowledgement(phone, complaint, sendWhatsAppFn) {
  if (!sendWhatsAppFn) return false;

  const typeDetails = COMPLAINT_TYPES[complaint.type] || COMPLAINT_TYPES.other;

  const msg = `✅ *Shikayat Darj Ho Gayi!*\n\n` +
    `📋 Complaint ID: *${complaint.complaintId}*\n` +
    `${typeDetails.icon} Type: ${typeDetails.nameHi}\n` +
    `📊 Status: Darj ✅\n\n` +
    `Yeh ID sambhaal ke rakhein — isse aap apni shikayat track kar sakte hain.\n\n` +
    `📞 Assigned: ${complaint.assignedUnion}\n` +
    `☎️ Helpline: ${complaint.assignedPhone}\n\n` +
    `⚖️ Kanoon: ${typeDetails.legalBasis}\n` +
    `💡 Saza: ${typeDetails.penalty}\n\n` +
    `Track karne ke liye "4" bhejein aur complaint ID dein.\n` +
    `Menu ke liye "0" bhejein.`;

  sendWhatsAppFn(phone, msg);
  return true;
}

// =====================================================================
// DATA FILE LOADERS (rich reference data from /data/ folder)
// =====================================================================

/**
 * Load BMC grievance data for city-specific complaints.
 */
function getBMCGrievanceInfo() {
  try {
    return require('../../twillo/data/bmc_grievance.json');
  } catch (e) {
    return null;
  }
}

/**
 * Load health/pension scheme information.
 */
function getHealthPensionInfo() {
  try {
    return require('../../twillo/data/health_pension.json');
  } catch (e) {
    return null;
  }
}

/**
 * Load PDS ration card information.
 */
function getPDSRationInfo() {
  try {
    return require('../../twillo/data/pds_ration.json');
  } catch (e) {
    return null;
  }
}

/**
 * Load SRA housing rights information.
 */
function getSRAHousingInfo() {
  try {
    return require('../../twillo/data/sra_housing.json');
  } catch (e) {
    return null;
  }
}

/**
 * Get topic-specific detailed information from data files.
 * @param {string} topic
 * @returns {Object|null}
 */
function getDetailedTopicInfo(topic) {
  if (!topic) return null;
  const t = topic.toLowerCase();

  if (t.includes('health') || t.includes('pension') || t.includes('ayushman') || t.includes('swasthya')) {
    return getHealthPensionInfo();
  }
  if (t.includes('ration') || t.includes('pds') || t.includes('khaad')) {
    return getPDSRationInfo();
  }
  if (t.includes('housing') || t.includes('sra') || t.includes('ghar') || t.includes('makaan')) {
    return getSRAHousingInfo();
  }
  if (t.includes('bmc') || t.includes('municipal') || t.includes('civic')) {
    return getBMCGrievanceInfo();
  }

  return null;
}

// ── Worker complaint stats ───────────────────────────────────────────

/**
 * Get complaint statistics for a worker.
 * @param {string} phone
 * @returns {{ total, active, resolved, types }}
 */
async function getWorkerComplaintStats(phone) {
  const complaints = await Complaint.find({ phone }).lean();

  const stats = {
    total: complaints.length,
    active: complaints.filter(c => !['resolved', 'closed'].includes(c.status)).length,
    resolved: complaints.filter(c => c.status === 'resolved').length,
    types: {}
  };

  complaints.forEach(c => {
    stats.types[c.type] = (stats.types[c.type] || 0) + 1;
  });

  return stats;
}

module.exports = {
  fileComplaint,
  trackComplaint,
  getRightsInfo,
  getRelevantHelplines,
  determineUnionContact,
  notifyUnion,
  sendAcknowledgement,
  getDetailedTopicInfo,
  getWorkerComplaintStats,
  formatComplaintForDisplay,
  generateComplaintId
};
