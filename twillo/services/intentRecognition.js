/**
 * Intent Recognition Service
 * Keyword-based intent matching for Civic Access modules
 */

// ── Module-specific intent patterns ──────────────────────────────────

const intentPatterns = {
  // SRA / Housing intents
  sra_eligibility: {
    keywords: ['eligibility', 'eligible', 'patra', 'yogya', 'qualify', 'sra', 'slum', 'rehab'],
    confidence: 0.85,
    module: 'sra'
  },
  sra_builder_delay: {
    keywords: ['builder', 'developer', 'delay', 'deri', 'construction', 'nahi ban raha', 'project late'],
    confidence: 0.85,
    module: 'sra'
  },
  sra_documents: {
    keywords: ['document', 'dastavez', 'kagaz', 'papers', 'kya chahiye', 'list'],
    confidence: 0.7,
    module: 'sra'
  },
  sra_transit: {
    keywords: ['transit', 'camp', 'temporary', 'rehne', 'ghar nahi diya', 'shifting'],
    confidence: 0.85,
    module: 'sra'
  },
  sra_flat_quality: {
    keywords: ['flat', 'defect', 'leakage', 'crack', 'quality', 'kharab', 'toota'],
    confidence: 0.8,
    module: 'sra'
  },
  sra_legal: {
    keywords: ['legal', 'notice', 'kanuni', 'court', 'complaint', 'shikayat'],
    confidence: 0.8,
    module: 'sra'
  },

  // PDS / Ration intents
  pds_entitlement: {
    keywords: ['ration', 'entitlement', 'haq', 'kitna milta', 'quota', 'anaj', 'wheat', 'rice', 'chawal', 'gehu'],
    confidence: 0.85,
    module: 'pds'
  },
  pds_short_quantity: {
    keywords: ['kam', 'less', 'short', 'poora nahi', 'quantity', 'weight'],
    confidence: 0.8,
    module: 'pds'
  },
  pds_quality: {
    keywords: ['quality', 'kharab', 'keede', 'insects', 'smell', 'badbu', 'geela', 'wet'],
    confidence: 0.8,
    module: 'pds'
  },
  pds_shop_closed: {
    keywords: ['shop', 'dukaan', 'band', 'closed', 'nahi khula', 'timing'],
    confidence: 0.85,
    module: 'pds'
  },
  pds_card_issue: {
    keywords: ['card', 'naam nahi', 'name missing', 'new card', 'naya card', 'aadhaar link', 'deleted'],
    confidence: 0.85,
    module: 'pds'
  },
  pds_complaint: {
    keywords: ['complaint', 'shikayat', 'report', 'fps', 'fair price'],
    confidence: 0.8,
    module: 'pds'
  },

  // e-Shram / Worker Registration intents
  eshram_register: {
    keywords: ['register', 'registration', 'card banao', 'card banana', 'e-shram', 'eshram', 'shram', 'UAN'],
    confidence: 0.9,
    module: 'eshram'
  },
  eshram_eligibility: {
    keywords: ['eligible', 'yogya', 'kaun ban sakta', 'worker', 'majdoor', 'mazdoor', 'labour'],
    confidence: 0.8,
    module: 'eshram'
  },
  eshram_benefits: {
    keywords: ['benefit', 'fayda', 'labh', 'insurance', 'bima', 'pension', 'kya milega'],
    confidence: 0.8,
    module: 'eshram'
  },
  eshram_documents: {
    keywords: ['document', 'dastavez', 'kya chahiye', 'aadhaar', 'bank account'],
    confidence: 0.7,
    module: 'eshram'
  },
  eshram_occupation: {
    keywords: ['occupation', 'kaam', 'work type', 'construction', 'driver', 'vendor', 'domestic', 'ghar ka kaam', 'rickshaw'],
    confidence: 0.75,
    module: 'eshram'
  },

  // BMC / Civic Complaint intents
  bmc_pothole: {
    keywords: ['pothole', 'gaddha', 'sadak', 'road', 'khadda', 'tooti', 'broken road'],
    confidence: 0.9,
    module: 'bmc'
  },
  bmc_garbage: {
    keywords: ['garbage', 'kachra', 'safai', 'kuda', 'waste', 'dustbin', 'cleaning'],
    confidence: 0.9,
    module: 'bmc'
  },
  bmc_water: {
    keywords: ['water', 'pani', 'supply', 'pipeline', 'leak', 'nahi aa raha', 'tanker'],
    confidence: 0.85,
    module: 'bmc'
  },
  bmc_drainage: {
    keywords: ['drainage', 'nala', 'gutter', 'sewage', 'naali', 'band', 'overflow', 'bhari'],
    confidence: 0.9,
    module: 'bmc'
  },
  bmc_streetlight: {
    keywords: ['light', 'batti', 'streetlight', 'street light', 'andhera', 'dark', 'bulb'],
    confidence: 0.85,
    module: 'bmc'
  },
  bmc_encroachment: {
    keywords: ['encroachment', 'kabza', 'illegal', 'footpath', 'hawker'],
    confidence: 0.8,
    module: 'bmc'
  },
  bmc_building_danger: {
    keywords: ['dangerous', 'khatarnak', 'building', 'collapse', 'girne wala', 'crack', 'imarat'],
    confidence: 0.95,
    module: 'bmc'
  },
  bmc_mosquito: {
    keywords: ['mosquito', 'machhar', 'dengue', 'malaria', 'fogging'],
    confidence: 0.85,
    module: 'bmc'
  },

  // Health / Pension intents
  health_ayushman: {
    keywords: ['ayushman', 'pmjay', 'jan arogya', 'health card', 'hospital', 'free treatment', 'ilaj'],
    confidence: 0.9,
    module: 'health'
  },
  health_mjpjay: {
    keywords: ['mahatma phule', 'phule', 'jeevandayee', 'mjpjay', 'surgery'],
    confidence: 0.9,
    module: 'health'
  },
  health_pension: {
    keywords: ['pension', 'vridha', 'old age', 'budhapa', 'retirement', 'monthly', 'mahina'],
    confidence: 0.85,
    module: 'health'
  },
  health_widow: {
    keywords: ['widow', 'vidhwa', 'niradhar', 'sanjay gandhi', 'destitute'],
    confidence: 0.9,
    module: 'health'
  },
  health_shram_yogi: {
    keywords: ['shram yogi', 'mandhan', 'worker pension', 'majdoor pension'],
    confidence: 0.85,
    module: 'health'
  },
  health_denied: {
    keywords: ['denied', 'mana', 'refused', 'nahi diya', 'charged', 'paisa liya', 'cashless nahi'],
    confidence: 0.85,
    module: 'health'
  },

  // Skill Builder intents
  // Labour Rights & Insurance intents
  labour_rights: {
    keywords: ['rights', 'haq', 'adhikar', 'kanoon', 'law', 'labour law', 'minimum wage', 'wages', 'vetan', 'payment', 'compensation', 'muavza', 'overtime', 'termination', 'nikala', 'injury', 'chot', 'child labour', 'bal shram', 'safety', 'mahila', 'maternity', 'contract', 'theka', 'migrant', 'pravasi', 'shikayat', 'complaint', 'grievance', 'union', 'shoshan', 'exploitation', 'pareshani'],
    confidence: 0.85,
    module: 'labour_rights'
  },

  skill_builder: {
    keywords: ['learn', 'seekhna', 'sikhna', 'skill', 'course', 'training', 'kaise kare', 'sikhaiye', 'banana chahta', 'banna chahta', 'driving', 'gaadi chalana', 'cooking', 'khana banana', 'mobile repair', 'english bolna', 'computer seekhna', 'silai', 'plumbing', 'electrician', 'bijli ka kaam'],
    confidence: 0.9,
    module: 'skill_builder'
  },

  // Common intents (module-agnostic)
  emergency: {
    keywords: ['urgent', 'emergency', 'jaldi', 'turant', 'help', 'madad', 'crisis', 'khatarnak'],
    confidence: 1.0,
    module: null
  },
  language_selection: {
    keywords: ['hindi', 'english', 'marathi', 'gujarati'],
    confidence: 0.9,
    module: null
  },
  yes_response: {
    keywords: ['yes', 'haan', 'hain', 'ok', 'theek', 'sahi', 'bilkul', 'ji'],
    confidence: 0.9,
    module: null
  },
  no_response: {
    keywords: ['no', 'nahi', 'na', 'nope', 'mat', 'nako'],
    confidence: 0.9,
    module: null
  }
};

/**
 * Recognize intent from speech text using keyword matching
 * @param {string} speechText - The transcribed speech text
 * @param {string|null} activeModule - Currently selected module to prioritize matching
 * @returns {Object} - { intent: string, confidence: number, module: string|null }
 */
function recognizeIntent(speechText, activeModule = null) {
  if (!speechText || typeof speechText !== 'string') {
    return { intent: 'unknown', confidence: 0, module: null };
  }

  const text = speechText.toLowerCase().trim();
  let bestMatch = { intent: 'unknown', confidence: 0, module: null };

  for (const [intent, pattern] of Object.entries(intentPatterns)) {
    const matchedKeywords = pattern.keywords.filter(keyword =>
      text.includes(keyword.toLowerCase())
    );

    if (matchedKeywords.length > 0) {
      let confidence = (matchedKeywords.length / pattern.keywords.length) * pattern.confidence;

      // Boost confidence if intent matches the active module
      if (activeModule && pattern.module === activeModule) {
        confidence *= 1.3;
      }

      if (confidence > bestMatch.confidence) {
        bestMatch = { intent, confidence: Math.min(confidence, 1.0), module: pattern.module };
      }
    }
  }

  if (bestMatch.confidence < 0.2) {
    return { intent: 'unknown', confidence: 0, module: activeModule };
  }

  return bestMatch;
}

/**
 * Extract civic entities from speech text
 * @param {string} speechText - The transcribed speech text
 * @returns {Object} - Extracted entities
 */
function extractEntities(speechText) {
  if (!speechText || typeof speechText !== 'string') {
    return { name: null, ward: null, address: null, category: null, documentType: null };
  }

  const text = speechText.toLowerCase();
  const entities = {
    name: null,
    ward: null,
    address: null,
    area: null,
    category: null,
    documentType: null
  };

  // Ward extraction (A, B, C, ... T, or ward names)
  const wardNames = {
    'fort': 'A', 'colaba': 'A',
    'dongri': 'B', 'sandhurst': 'B',
    'bhuleshwar': 'C', 'kalbadevi': 'C',
    'malabar hill': 'D', 'grant road': 'D',
    'byculla': 'E', 'reay road': 'E',
    'matunga': 'F_North', 'sion': 'F_North',
    'parel': 'F_South', 'sewri': 'F_South',
    'dharavi': 'G_North', 'dadar': 'G_North',
    'worli': 'G_South', 'prabhadevi': 'G_South',
    'bandra east': 'H_East', 'khar east': 'H_East',
    'bandra west': 'H_West', 'khar west': 'H_West',
    'andheri east': 'K_East', 'vile parle': 'K_East',
    'andheri west': 'K_West', 'jogeshwari': 'K_West',
    'kurla': 'L', 'ghatkopar': 'N',
    'govandi': 'M_East', 'mankhurd': 'M_East',
    'chembur': 'M_West',
    'malad': 'P_North', 'kandivali': 'P_North',
    'goregaon': 'P_South',
    'borivali': 'R_Central',
    'dahisar': 'R_North',
    'bhandup': 'S', 'mulund': 'S'
  };

  for (const [areaName, ward] of Object.entries(wardNames)) {
    if (text.includes(areaName)) {
      entities.ward = ward;
      entities.area = areaName.charAt(0).toUpperCase() + areaName.slice(1);
      break;
    }
  }

  // BMC complaint category extraction
  const bmcCategories = {
    'pothole': 'pothole', 'gaddha': 'pothole', 'khadda': 'pothole', 'road': 'pothole',
    'garbage': 'garbage', 'kachra': 'garbage', 'safai': 'garbage', 'waste': 'garbage',
    'water': 'water_supply', 'pani': 'water_supply', 'pipeline': 'water_supply',
    'drainage': 'drainage', 'nala': 'drainage', 'gutter': 'drainage', 'sewage': 'drainage',
    'light': 'streetlight', 'batti': 'streetlight',
    'encroachment': 'encroachment', 'kabza': 'encroachment',
    'dangerous': 'building_danger', 'khatarnak': 'building_danger', 'collapse': 'building_danger',
    'mosquito': 'mosquito', 'machhar': 'mosquito', 'dengue': 'mosquito'
  };

  for (const [keyword, category] of Object.entries(bmcCategories)) {
    if (text.includes(keyword)) {
      entities.category = category;
      break;
    }
  }

  // Document type extraction
  const docTypes = {
    'aadhaar': 'aadhaar', 'aadhar': 'aadhaar',
    'ration card': 'ration_card', 'ration': 'ration_card',
    'voter id': 'voter_id', 'voter': 'voter_id',
    'pan card': 'pan', 'pan': 'pan',
    'bank': 'bank_account', 'passbook': 'bank_account'
  };

  for (const [keyword, docType] of Object.entries(docTypes)) {
    if (text.includes(keyword)) {
      entities.documentType = docType;
      break;
    }
  }

  return entities;
}

/**
 * Map DTMF digit to module name
 * @param {string} digit - DTMF digit (1-5)
 * @returns {string|null} - Module name or null
 */
function mapDigitToModule(digit) {
  const mapping = {
    '1': 'sra',
    '2': 'pds',
    '3': 'eshram',
    '4': 'bmc',
    '5': 'health',
    '6': 'worker',
    '7': 'skill_builder',
    '8': 'labour_rights'
  };
  return mapping[digit] || null;
}

/**
 * Try to detect module from speech (when user speaks instead of pressing digit)
 * @param {string} speechText - Transcribed speech
 * @returns {string|null} - Detected module or null
 */
function detectModuleFromSpeech(speechText) {
  if (!speechText) return null;
  const text = speechText.toLowerCase();

  const moduleKeywords = {
    sra: ['housing', 'ghar', 'rehne', 'sra', 'slum', 'makaan', 'flat', 'rehabilitation', 'ek'],
    pds: ['ration', 'khana', 'anaj', 'pds', 'food', 'dukaan', 'fair price', 'do'],
    eshram: ['worker', 'majdoor', 'mazdoor', 'shram', 'labour', 'registration', 'card', 'teen'],
    bmc: ['complaint', 'shikayat', 'civic', 'bmc', 'municipality', 'road', 'pani', 'kachra', 'char'],
    health: ['health', 'sehat', 'pension', 'dawai', 'hospital', 'doctor', 'insurance', 'paanch'],
    worker: ['mazdoor sahayata', 'kaam darj', 'daily wage', 'dihadi', 'paisa nahi', 'hisaab', 'chheh', 'six'],
    skill_builder: ['learn', 'seekhna', 'sikhna', 'skill', 'course', 'training', 'driving', 'gaadi', 'cooking', 'khana banana', 'mobile repair', 'english bolna', 'computer', 'silai', 'plumbing', 'electrician', 'saat', 'seven'],
    labour_rights: ['rights', 'haq', 'adhikar', 'kanoon', 'law', 'labour', 'mazdoor', 'wages', 'vetan', 'minimum wage', 'shikayat', 'complaint', 'grievance', 'union', 'shoshan', 'aath', 'eight']
  };

  let bestModule = null;
  let bestCount = 0;

  for (const [mod, keywords] of Object.entries(moduleKeywords)) {
    const count = keywords.filter(kw => text.includes(kw)).length;
    if (count > bestCount) {
      bestCount = count;
      bestModule = mod;
    }
  }

  return bestModule;
}

/**
 * Detect language from speech text
 * @param {string} speechText - The transcribed speech text
 * @returns {string} - Language code ('hi-IN' or 'en-IN')
 */
function detectLanguage(speechText) {
  if (!speechText) return 'hi-IN';

  const text = speechText.toLowerCase();

  const hindiPatterns = ['hindi', 'हिंदी', 'hindi mein'];
  const englishPatterns = ['english', 'angrezi', 'english mein'];

  for (const pattern of hindiPatterns) {
    if (text.includes(pattern)) {
      return 'hi-IN';
    }
  }

  for (const pattern of englishPatterns) {
    if (text.includes(pattern)) {
      return 'en-IN';
    }
  }

  return 'hi-IN';
}

module.exports = {
  recognizeIntent,
  extractEntities,
  detectLanguage,
  mapDigitToModule,
  detectModuleFromSpeech,
  intentPatterns
};
