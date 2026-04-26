/**
 * Case Generator Service
 * Generates unique case/complaint IDs and builds structured case objects
 */

// In-memory case store (replace with DB in production)
const cases = new Map();

// Module prefix mapping
const MODULE_PREFIX = {
  sra: 'SRA',
  pds: 'PDS',
  eshram: 'ESH',
  bmc: 'BMC',
  health: 'HLT'
};

/**
 * Generate a unique case ID
 * Format: MODULE-YYYYMMDD-XXXXX (e.g., BMC-20260228-00042)
 * @param {string} module - Module name (sra, pds, eshram, bmc, health)
 * @returns {string} - Unique case ID
 */
function generateCaseId(module) {
  const prefix = MODULE_PREFIX[module] || 'CIV';
  const date = new Date();
  const dateStr = date.getFullYear().toString() +
    String(date.getMonth() + 1).padStart(2, '0') +
    String(date.getDate()).padStart(2, '0');
  const seq = String(cases.size + 1).padStart(5, '0');
  return `${prefix}-${dateStr}-${seq}`;
}

/**
 * Build a structured case object from conversation data
 * @param {Object} params - Case parameters
 * @param {string} params.module - Module name
 * @param {string} params.callSid - Twilio Call SID
 * @param {string} params.callerNumber - Caller's phone number
 * @param {string} params.language - Language code
 * @param {Object} params.caseData - Collected case data (name, aadhaar, ward, complaint, etc.)
 * @param {Array} params.transcript - Conversation transcript
 * @returns {Object} - Structured case object
 */
function buildCase({ module, callSid, callerNumber, language, caseData = {}, transcript = [] }) {
  const caseId = generateCaseId(module);
  const now = new Date();

  const caseObj = {
    caseId,
    module,
    status: 'open',
    priority: determinePriority(module, caseData),
    createdAt: now.toISOString(),
    caller: {
      phone: callerNumber,
      name: caseData.name || null,
      aadhaar: caseData.aadhaar || null,
      language
    },
    location: {
      ward: caseData.ward || null,
      address: caseData.address || null,
      area: caseData.area || null
    },
    details: {
      category: caseData.category || null,
      description: caseData.description || null,
      subcategory: caseData.subcategory || null
    },
    actions: {
      smsNotified: false,
      escalated: false,
      resolved: false
    },
    transcript: transcript.slice(-10), // Last 10 exchanges
    callSid
  };

  // Store case
  cases.set(caseId, caseObj);

  return caseObj;
}

/**
 * Determine case priority based on module and data
 * @param {string} module - Module name
 * @param {Object} caseData - Case data
 * @returns {string} - Priority level (critical, high, medium, low)
 */
function determinePriority(module, caseData) {
  // BMC dangerous building = critical
  if (module === 'bmc' && caseData.category === 'building_danger') return 'critical';
  // BMC drainage = high (flooding risk)
  if (module === 'bmc' && caseData.category === 'drainage') return 'high';
  // Health emergency = critical
  if (module === 'health' && caseData.emergency) return 'critical';
  // SRA transit camp = high
  if (module === 'sra' && caseData.category === 'transit_camp') return 'high';
  // PDS short quantity = medium
  if (module === 'pds') return 'medium';
  // Default
  return 'medium';
}

/**
 * Format case summary for SMS delivery
 * @param {Object} caseObj - Case object
 * @param {string} language - Language code
 * @returns {string} - SMS-friendly summary text
 */
function formatCaseSMS(caseObj, language = 'hi-IN') {
  if (language === 'hi-IN') {
    return [
      `Case ID: ${caseObj.caseId}`,
      `Module: ${getModuleNameHi(caseObj.module)}`,
      caseObj.details.category ? `Category: ${caseObj.details.category}` : null,
      caseObj.details.description ? `Details: ${caseObj.details.description}` : null,
      caseObj.location.ward ? `Ward: ${caseObj.location.ward}` : null,
      `Status: Open`,
      `Date: ${new Date(caseObj.createdAt).toLocaleDateString('hi-IN')}`,
      `Helpline: ${getHelpline(caseObj.module)}`
    ].filter(Boolean).join('\n');
  }

  return [
    `Case ID: ${caseObj.caseId}`,
    `Module: ${getModuleNameEn(caseObj.module)}`,
    caseObj.details.category ? `Category: ${caseObj.details.category}` : null,
    caseObj.details.description ? `Details: ${caseObj.details.description}` : null,
    caseObj.location.ward ? `Ward: ${caseObj.location.ward}` : null,
    `Status: Open`,
    `Date: ${new Date(caseObj.createdAt).toLocaleDateString('en-IN')}`,
    `Helpline: ${getHelpline(caseObj.module)}`
  ].filter(Boolean).join('\n');
}

/**
 * Get Hindi module display name
 */
function getModuleNameHi(module) {
  const names = {
    sra: 'Housing / SRA',
    pds: 'Ration / PDS',
    eshram: 'Worker Registration / e-Shram',
    bmc: 'Civic Complaint / BMC',
    health: 'Health & Pension'
  };
  return names[module] || module;
}

/**
 * Get English module display name
 */
function getModuleNameEn(module) {
  const names = {
    sra: 'Housing / SRA',
    pds: 'Ration / PDS',
    eshram: 'Worker Registration / e-Shram',
    bmc: 'Civic Complaint / BMC',
    health: 'Healthcare & Pension'
  };
  return names[module] || module;
}

/**
 * Get helpline number for a module
 */
function getHelpline(module) {
  const helplines = {
    sra: '022-22641818',
    pds: '1967',
    eshram: '14434',
    bmc: '1916',
    health: '14555'
  };
  return helplines[module] || '1916';
}

/**
 * Get case by ID
 */
function getCase(caseId) {
  return cases.get(caseId) || null;
}

/**
 * Update case
 */
function updateCase(caseId, updates) {
  const existing = cases.get(caseId);
  if (!existing) return null;
  const updated = { ...existing, ...updates };
  cases.set(caseId, updated);
  return updated;
}

/**
 * Get all open cases (for monitoring)
 */
function getAllCases() {
  return Array.from(cases.values());
}

module.exports = {
  generateCaseId,
  buildCase,
  formatCaseSMS,
  getCase,
  updateCase,
  getAllCases,
  getModuleNameHi,
  getModuleNameEn,
  getHelpline
};
