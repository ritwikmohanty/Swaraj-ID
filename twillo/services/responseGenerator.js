/**
 * Response Generator Service
 * Civic module response templates based on intents
 */

const sraData = require('../data/sra_housing.json');
const pdsData = require('../data/pds_ration.json');
const eshramData = require('../data/eshram_worker.json');
const bmcData = require('../data/bmc_grievance.json');
const healthData = require('../data/health_pension.json');

// ── SRA Housing Responses ────────────────────────────────────────────

const sraResponses = {
  sra_eligibility: {
    'hi-IN': (entities) => {
      const criteria = sraData.eligibility.criteria;
      return `SRA ke liye yogyata: Aapko notified slum area mein rehna chahiye, 1 January 2000 se pehle ka proof hona chahiye, aur Aadhaar ya Voter ID hona zaroori hai. Kya aap in sab criteria ko poora karte hain?`;
    },
    'en-IN': (entities) => {
      return `SRA eligibility: You must be a resident of a notified slum area, have proof of residence before January 1, 2000 cutoff, and possess a valid Aadhaar or Voter ID. Do you meet these criteria?`;
    }
  },
  sra_builder_delay: {
    'hi-IN': (entities) => {
      const issue = sraData.common_issues.builder_delay;
      return `Builder ki deri ke liye aap SRA CEO office mein complaint kar sakte hain. Helpline: ${issue.contact}. Yeh MRTP Act Section 33(10) ke under aata hai. Kya main aapke liye complaint draft karoon?`;
    },
    'en-IN': (entities) => {
      const issue = sraData.common_issues.builder_delay;
      return `For builder delay, you can file a complaint with the SRA CEO office. Helpline: ${issue.contact}. This falls under MRTP Act Section 33(10). Should I draft a complaint for you?`;
    }
  },
  sra_documents: {
    'hi-IN': () => {
      return `SRA ke liye yeh documents chahiye: Aadhaar Card, Voter ID ya Ration Card, Bijli ya Pani ka bill, Sabhi family members ka photo ID, Slum survey ka proof, aur Property non-ownership affidavit. Kya aapke paas yeh sab hain?`;
    },
    'en-IN': () => {
      return `Documents needed for SRA: Aadhaar Card, Voter ID or Ration Card, Electricity or Water bill, Photo ID of all family members, Slum survey proof, and Non-ownership affidavit. Do you have all these?`;
    }
  },
  sra_transit: {
    'hi-IN': () => {
      const issue = sraData.common_issues.transit_camp;
      return `Agar builder ne transit accommodation nahi diya hai, to aap SRA ya MHADA mein complaint karein. MHADA Helpline: ${issue.contact}. Yeh SRA Regulation Chapter 6 ke under hai. Kya main aapki complaint darj karoon?`;
    },
    'en-IN': () => {
      const issue = sraData.common_issues.transit_camp;
      return `If the builder has not provided transit accommodation, file a complaint with SRA or MHADA. MHADA Helpline: ${issue.contact}. This is under SRA Regulation Chapter 6. Should I register your complaint?`;
    }
  },
  sra_flat_quality: {
    'hi-IN': () => {
      const issue = sraData.common_issues.flat_quality;
      return `Flat mein defect ke liye builder ko written complaint dein aur copy SRA ko bhejein. Aap MahaRERA mein bhi complaint kar sakte hain. MahaRERA: ${issue.contact}. Yeh RERA Act 2016 Section 14 ke under hai.`;
    },
    'en-IN': () => {
      const issue = sraData.common_issues.flat_quality;
      return `For flat defects, submit a written complaint to the builder and send a copy to SRA. You can also complain to MahaRERA: ${issue.contact}. This falls under RERA Act 2016 Section 14.`;
    }
  },
  sra_legal: {
    'hi-IN': () => {
      return `Main aapke liye legal notice ka draft bana sakta hoon. Iske liye mujhe builder ka naam, aapka naam, address, aur samasya ki details chahiye. Kya aap mujhe yeh jaankari de sakte hain?`;
    },
    'en-IN': () => {
      return `I can draft a legal notice for you. I will need the builder name, your name, address, and issue details. Can you provide this information?`;
    }
  }
};

// ── PDS Ration Responses ─────────────────────────────────────────────

const pdsResponses = {
  pds_entitlement: {
    'hi-IN': () => {
      const aay = pdsData.card_types.AAY;
      const phh = pdsData.card_types.PHH;
      return `Ration entitlement: AAY (Yellow) card pe ${aay.entitlement.rice}. PHH (Orange) card pe ${phh.entitlement.rice}. Aapke paas kaunsa card hai?`;
    },
    'en-IN': () => {
      const aay = pdsData.card_types.AAY;
      const phh = pdsData.card_types.PHH;
      return `Ration entitlement: AAY (Yellow) card gets ${aay.entitlement.rice}. PHH (Orange) card gets ${phh.entitlement.rice}. Which card type do you have?`;
    }
  },
  pds_short_quantity: {
    'hi-IN': () => {
      const issue = pdsData.common_complaints.short_quantity;
      return `Agar ration kam mil raha hai, to aap ${issue.helpline} par call karke shikayat darj karein. Isko District Supply Officer ke paas escalate kar sakte hain. Kya main aapki shikayat darj karoon?`;
    },
    'en-IN': () => {
      const issue = pdsData.common_complaints.short_quantity;
      return `If you are getting less ration, call ${issue.helpline} to file a complaint. This can be escalated to the District Supply Officer. Should I register your complaint?`;
    }
  },
  pds_quality: {
    'hi-IN': () => {
      const issue = pdsData.common_complaints.quality_issue;
      return `Kharab quality ke anaj ki shikayat ke liye sample rakhein aur photo evidence ke saath ${issue.helpline} par complaint karein. Yeh Tehsildar ya District Supply Officer tak jaayegi.`;
    },
    'en-IN': () => {
      const issue = pdsData.common_complaints.quality_issue;
      return `For poor quality grain, keep a sample and file a complaint with photo evidence on ${issue.helpline}. This will go to the Tehsildar or District Supply Officer.`;
    }
  },
  pds_shop_closed: {
    'hi-IN': () => {
      const issue = pdsData.common_complaints.shop_closed;
      return `Agar FPS dukaan nahi khul rahi, to Taluka Supply Officer ko report karein. Helpline: ${issue.helpline}. District Collector tak escalate ho sakta hai. Kya main complaint darj karoon?`;
    },
    'en-IN': () => {
      const issue = pdsData.common_complaints.shop_closed;
      return `If the FPS shop is not opening, report to the Taluka Supply Officer. Helpline: ${issue.helpline}. This can be escalated to the District Collector. Should I file a complaint?`;
    }
  },
  pds_card_issue: {
    'hi-IN': () => {
      const issue = pdsData.common_complaints.name_missing;
      return `Ration card mein naam nahi ya delete ho gaya to Tehsil office mein Aadhaar aur address proof ke saath apply karein. Toll free helpline: ${issue.helpline}. Kya aapko naya card chahiye ya naam add karwana hai?`;
    },
    'en-IN': () => {
      const issue = pdsData.common_complaints.name_missing;
      return `If your name is missing from the ration card, apply at the Tehsil office with Aadhaar and address proof. Toll free helpline: ${issue.helpline}. Do you need a new card or want to add a name?`;
    }
  },
  pds_complaint: {
    'hi-IN': () => {
      return `FPS dukaan ke khilaf shikayat darj karne ke liye mujhe aapka naam, ration card number, dukaan ka naam, aur samasya ki details chahiye. Kya aap bata sakte hain?`;
    },
    'en-IN': () => {
      return `To file a complaint against the FPS shop, I need your name, ration card number, shop name, and complaint details. Can you provide these?`;
    }
  }
};

// ── e-Shram Worker Registration Responses ────────────────────────────

const eshramResponses = {
  eshram_register: {
    'hi-IN': () => {
      return `e-Shram registration ke liye aapko Aadhaar card, Aadhaar se linked mobile number, aur bank account chahiye. Main aapko step by step guide karunga. Pehle, kya aapke paas Aadhaar card hai?`;
    },
    'en-IN': () => {
      return `For e-Shram registration you need Aadhaar card, Aadhaar-linked mobile number, and bank account. I will guide you step by step. First, do you have an Aadhaar card?`;
    }
  },
  eshram_eligibility: {
    'hi-IN': () => {
      return `e-Shram ke liye: Umr 16 se 59 saal, asangathit kshetra ka kaamgar, EPFO ya ESIC member nahi, aur saalana aay 2 lakh se kam. Construction worker, street vendor, domestic help, rickshaw driver, khet mazdoor sab eligible hain. Kya aap eligible hain?`;
    },
    'en-IN': () => {
      return `e-Shram eligibility: Age 16-59, unorganized sector worker, not EPFO/ESIC member, income less than 2 lakh per year. Construction workers, street vendors, domestic helpers, rickshaw drivers, agricultural labourers are all eligible. Are you eligible?`;
    }
  },
  eshram_benefits: {
    'hi-IN': () => {
      return `e-Shram card ke fayde: 2 lakh ka durghatna bima, PM Shram Yogi Mandhan pension, Ayushman Bharat free health coverage, aur ration aur housing schemes mein priority. Kya aap registration karna chahte hain?`;
    },
    'en-IN': () => {
      return `e-Shram card benefits: 2 lakh accidental insurance, PM Shram Yogi Mandhan pension, free Ayushman Bharat health coverage, and priority for ration and housing schemes. Would you like to register?`;
    }
  },
  eshram_documents: {
    'hi-IN': () => {
      return `e-Shram ke liye sirf 3 cheezein chahiye: Aadhaar Card, Aadhaar se linked mobile number, aur Bank passbook ya cancelled cheque. Kya aapke paas yeh sab hain?`;
    },
    'en-IN': () => {
      return `For e-Shram you only need 3 things: Aadhaar Card, Aadhaar-linked mobile number, and Bank passbook or cancelled cheque. Do you have all these?`;
    }
  },
  eshram_occupation: {
    'hi-IN': () => {
      const cats = eshramData.occupation_categories;
      return `Aapka kaam kis category mein aata hai? Construction worker, Street vendor, Ghar ka kaam, Auto-Rickshaw driver, Khet mazdoor, Machhiwala, ya koi aur? Mujhe bataiye.`;
    },
    'en-IN': () => {
      return `Which category does your work fall under? Construction worker, Street vendor, Domestic worker, Auto-Rickshaw driver, Agricultural labourer, Fisherman, or Other? Please tell me.`;
    }
  }
};

// ── BMC Civic Complaint Responses ────────────────────────────────────

const bmcResponses = {
  bmc_pothole: {
    'hi-IN': (entities) => {
      const cat = bmcData.complaint_categories.pothole;
      const ward = entities.ward ? ` Ward ${entities.ward}` : '';
      return `Sadak mein gaddha ki shikayat darj karunga.${ward} mein Roads Department ko bhejenge. Resolution time ${cat.sla_hours} ghante hai. Aapka exact location bataiye.`;
    },
    'en-IN': (entities) => {
      const cat = bmcData.complaint_categories.pothole;
      const ward = entities.ward ? ` Ward ${entities.ward}` : '';
      return `I will register your pothole complaint.${ward} will be sent to Roads Department. Resolution time is ${cat.sla_hours} hours. Please tell me the exact location.`;
    }
  },
  bmc_garbage: {
    'hi-IN': (entities) => {
      const cat = bmcData.complaint_categories.garbage;
      return `Kachra aur safai ki complaint darj karunga. SWM department ko bhejenge. ${cat.sla_hours} ghante mein action hoga. Kahan ka masla hai, area ya ward bataiye.`;
    },
    'en-IN': (entities) => {
      const cat = bmcData.complaint_categories.garbage;
      return `I will register your garbage complaint. Will be sent to SWM department. Action within ${cat.sla_hours} hours. Please tell me the area or ward.`;
    }
  },
  bmc_water: {
    'hi-IN': (entities) => {
      const cat = bmcData.complaint_categories.water_supply;
      return `Pani ki samasya ki complaint darj karunga. Hydraulic Engineering department dekhegi. ${cat.sla_hours} ghante mein response milega. Aapka area bataiye.`;
    },
    'en-IN': (entities) => {
      const cat = bmcData.complaint_categories.water_supply;
      return `I will register your water supply complaint. Hydraulic Engineering will handle it. Response within ${cat.sla_hours} hours. Please tell me your area.`;
    }
  },
  bmc_drainage: {
    'hi-IN': (entities) => {
      const cat = bmcData.complaint_categories.drainage;
      return `Nala ya gutter band ki complaint darj karunga. Sewerage department ko turant bhejenge. ${cat.sla_hours} ghante mein action hoga. Kahan hai, bataiye.`;
    },
    'en-IN': (entities) => {
      const cat = bmcData.complaint_categories.drainage;
      return `I will register your drainage complaint. Will be sent to Sewerage department immediately. Action within ${cat.sla_hours} hours. Please tell me the location.`;
    }
  },
  bmc_streetlight: {
    'hi-IN': (entities) => {
      const cat = bmcData.complaint_categories.streetlight;
      return `Streetlight kharab ki complaint Electrical Department ko jaayegi. ${cat.sla_hours} ghante mein dekhenge. Kaunsi road ya area mein hai?`;
    },
    'en-IN': (entities) => {
      const cat = bmcData.complaint_categories.streetlight;
      return `Streetlight complaint will go to Electrical Department. Will be addressed within ${cat.sla_hours} hours. Which road or area is it in?`;
    }
  },
  bmc_encroachment: {
    'hi-IN': (entities) => {
      const cat = bmcData.complaint_categories.encroachment;
      return `Encroachment ki complaint Removal department ko bhejenge. ${cat.sla_hours} ghante mein action expected hai. Kahan encroachment hai, bataiye.`;
    },
    'en-IN': (entities) => {
      const cat = bmcData.complaint_categories.encroachment;
      return `Encroachment complaint will be sent to the Removal department. Action expected within ${cat.sla_hours} hours. Please tell me the location.`;
    }
  },
  bmc_building_danger: {
    'hi-IN': (entities) => {
      const cat = bmcData.complaint_categories.building_danger;
      return `Khatarnak building ki complaint URGENT hai! Building Inspector ko turant bhejenge. ${cat.sla_hours} ghante mein action hoga. Kahan hai yeh building? Agar khatre mein hain to 108 par call karein.`;
    },
    'en-IN': (entities) => {
      const cat = bmcData.complaint_categories.building_danger;
      return `Dangerous building complaint is URGENT! Will be sent to Building Inspector immediately. Action within ${cat.sla_hours} hours. Where is this building? If in danger, call 108.`;
    }
  },
  bmc_mosquito: {
    'hi-IN': (entities) => {
      const cat = bmcData.complaint_categories.mosquito;
      return `Machhar aur vector control ki complaint Health Inspector ko jaayegi. ${cat.sla_hours} ghante mein fogging hogi. Kaunsa area hai?`;
    },
    'en-IN': (entities) => {
      const cat = bmcData.complaint_categories.mosquito;
      return `Mosquito and vector control complaint will go to Health Inspector. Fogging within ${cat.sla_hours} hours. Which area?`;
    }
  }
};

// ── Health & Pension Responses ───────────────────────────────────────

const healthResponses = {
  health_ayushman: {
    'hi-IN': () => {
      const scheme = healthData.schemes.pmjay;
      return `Ayushman Bharat mein har saal 5 lakh tak ka free treatment milta hai. Aap eligible hain ya nahi, yeh check karne ke liye ${scheme.helpline} par call karein ya Aadhaar number se pmjay.gov.in par check karein. Kya aap check karna chahte hain?`;
    },
    'en-IN': () => {
      const scheme = healthData.schemes.pmjay;
      return `Ayushman Bharat provides up to 5 lakh free treatment per year. To check eligibility, call ${scheme.helpline} or check on pmjay.gov.in with your Aadhaar. Would you like to check?`;
    }
  },
  health_mjpjay: {
    'hi-IN': () => {
      const scheme = healthData.schemes.mahatma_phule;
      return `Mahatma Phule Yojana mein 1.5 lakh tak ka free treatment milta hai. Yellow ya Orange ration card chahiye. Helpline: ${scheme.helpline}. 971 surgeries cover hoti hain. Kya aapke paas Yellow ya Orange ration card hai?`;
    },
    'en-IN': () => {
      const scheme = healthData.schemes.mahatma_phule;
      return `Mahatma Phule Yojana provides up to 1.5 lakh free treatment. Yellow or Orange ration card required. Helpline: ${scheme.helpline}. 971 surgeries are covered. Do you have a Yellow or Orange ration card?`;
    }
  },
  health_pension: {
    'hi-IN': () => {
      const scheme = healthData.schemes.old_age_pension;
      return `Vridha pension: 65 saal se zyada aur BPL family ke liye har mahine 600 rupaye milte hain. Aadhaar, umr ka proof, aur BPL certificate chahiye. Gram Panchayat ya Municipal office mein apply karein.`;
    },
    'en-IN': () => {
      const scheme = healthData.schemes.old_age_pension;
      return `Old age pension: Rs 600 per month for those aged 65+ from BPL families. Need Aadhaar, age proof, and BPL certificate. Apply at Gram Panchayat or Municipal office.`;
    }
  },
  health_widow: {
    'hi-IN': () => {
      const scheme = healthData.schemes.widow_pension;
      return `Sanjay Gandhi Niradhar Pension mein vidhwa, niradhar, ya 40% se zyada viklang logon ko 1000 se 1500 rupaye mahina milta hai. Saalana aay 21000 se kam honi chahiye. Kya aap apply karna chahti hain?`;
    },
    'en-IN': () => {
      const scheme = healthData.schemes.widow_pension;
      return `Sanjay Gandhi Niradhar Pension provides Rs 1000-1500 per month for widows, destitute, or 40%+ disabled persons. Annual income must be less than Rs 21,000. Would you like to apply?`;
    }
  },
  health_shram_yogi: {
    'hi-IN': () => {
      const scheme = healthData.schemes.pm_shram_yogi;
      return `PM Shram Yogi Mandhan mein 60 saal ke baad 3000 rupaye mahina pension milegi. 18 se 40 saal ke asangathit worker eligible hain. Mahina contribution 55 se 200 rupaye hai. Kya aap enroll karna chahte hain?`;
    },
    'en-IN': () => {
      const scheme = healthData.schemes.pm_shram_yogi;
      return `PM Shram Yogi Mandhan gives Rs 3000 monthly pension after age 60. Unorganized workers aged 18-40 are eligible. Monthly contribution is Rs 55 to Rs 200. Would you like to enroll?`;
    }
  },
  health_denied: {
    'hi-IN': () => {
      return `Agar hospital ne ilaj se mana kiya ya paisa liya jab scheme mein cashless hona chahiye tha, to yeh niyam ka ulanghan hai. Main aapke liye compliance notice draft kar sakta hoon. Hospital ka naam aur date bataiye.`;
    },
    'en-IN': () => {
      return `If the hospital denied treatment or charged money when it should have been cashless under the scheme, this is a violation. I can draft a compliance notice for you. Please tell me the hospital name and date.`;
    }
  }
};

// ── Common Responses ─────────────────────────────────────────────────

const commonResponses = {
  emergency: {
    'hi-IN': () => {
      return `Yeh urgent lag raha hai. Agar jaan ka khatra hai to 108 par call karein. BMC helpline: 1916. Kya main aapko kisi department se connect karoon?`;
    },
    'en-IN': () => {
      return `This seems urgent. If there is danger to life, call 108. BMC helpline: 1916. Should I connect you to a department?`;
    }
  },
  yes_response: {
    'hi-IN': (entities, context) => {
      if (context.pendingAction === 'sms') {
        return "Theek hai, main aapko SMS bhej raha hoon case details ke saath. Kya main aur kisi mudde mein madad kar sakta hoon?";
      }
      if (context.pendingAction === 'complaint') {
        return "Theek hai, aapki complaint darj ho gayi hai. Aapko SMS par case ID milega.";
      }
      return "Theek hai. Kya main aur kisi mudde mein madad kar sakta hoon?";
    },
    'en-IN': (entities, context) => {
      if (context.pendingAction === 'sms') {
        return "Okay, sending you an SMS with case details. Can I help with any other issue?";
      }
      if (context.pendingAction === 'complaint') {
        return "Okay, your complaint has been registered. You will receive a case ID via SMS.";
      }
      return "Okay. Can I help with any other issue?";
    }
  },
  no_response: {
    'hi-IN': () => {
      return "Theek hai. Kya main aur kisi mudde mein madad kar sakta hoon?";
    },
    'en-IN': () => {
      return "Okay. Can I help with any other issue?";
    }
  },
  unknown: {
    'hi-IN': () => {
      return "Kshama karein, main samajh nahi paya. Kripya apni samasya ko thoda aur detail mein bataiye, ya phir main menu par wapas jaane ke liye zero dabayein.";
    },
    'en-IN': () => {
      return "Sorry, I did not understand. Please describe your issue in more detail, or press zero to go back to the main menu.";
    }
  }
};

// ── All responses merged ─────────────────────────────────────────────

const allResponses = {
  ...sraResponses,
  ...pdsResponses,
  ...eshramResponses,
  ...bmcResponses,
  ...healthResponses,
  ...commonResponses
};

/**
 * Generate response based on intent, entities, and language
 * @param {string} intent - The recognized intent
 * @param {Object} entities - Extracted entities
 * @param {string} language - Language code ('hi-IN' or 'en-IN')
 * @param {Object} context - Conversation context
 * @returns {string} - Response text
 */
function generateResponse(intent, entities = {}, language = 'hi-IN', context = {}) {
  const handler = allResponses[intent]?.[language];
  if (handler) {
    return handler(entities, context);
  }
  return allResponses.unknown[language](entities, context);
}

/**
 * Get follow-up question (case summary / SMS offer)
 * @param {string} language - Language code
 * @param {string} module - Active module
 * @returns {string} - Follow-up question
 */
function getFollowUpQuestion(language = 'hi-IN', module = null) {
  const questions = {
    'hi-IN': "Kya main yeh jaankari aapke phone par SMS bhejoon?",
    'en-IN': "Should I send this information to your phone via SMS?"
  };
  return questions[language] || questions['hi-IN'];
}

/**
 * Get IVR main menu prompt
 * @param {string} language - Language code
 * @returns {string} - IVR menu text
 */
function getMainMenu(language = 'hi-IN') {
  const menus = {
    'hi-IN': "Aap kis madad ke liye phone kar rahe hain? Ek dabayein Housing ke liye, Do dabayein Ration ke liye, Teen dabayein Worker Registration ke liye, Char dabayein Civic Complaint ke liye, Paanch dabayein Health aur Pension ke liye, Chheh dabayein Mazdoor Sahayata ke liye, Saat dabayein Skill Seekhne ke liye, Aath dabayein Mazdoor Adhikar aur Shikayat ke liye.",
    'en-IN': "What do you need help with? Press 1 for Housing, 2 for Ration, 3 for Worker Registration, 4 for Civic Complaint, 5 for Health and Pension, 6 for Daily Wage Worker Help, 7 for Skill Learning, 8 for Labour Rights and Grievance."
  };
  return menus[language] || menus['hi-IN'];
}

/**
 * Get module welcome message after selection
 * @param {string} module - Selected module
 * @param {string} language - Language code
 * @returns {string} - Welcome message for the module
 */
function getModuleWelcome(module, language = 'hi-IN') {
  const welcomes = {
    sra: {
      'hi-IN': "Aapne Housing aur SRA chuna hai. Kya aap eligibility check karna chahte hain, builder ki shikayat karna chahte hain, ya documents ki jaankari chahiye?",
      'en-IN': "You selected Housing and SRA. Would you like to check eligibility, file a builder complaint, or get document information?"
    },
    pds: {
      'hi-IN': "Aapne Ration aur PDS chuna hai. Kya aap ration ki haq jaankari chahte hain, shikayat darj karna chahte hain, ya card ki samasya hai?",
      'en-IN': "You selected Ration and PDS. Would you like entitlement information, file a complaint, or report a card issue?"
    },
    eshram: {
      'hi-IN': "Aapne Worker Registration chuna hai. Kya aap e-Shram card banana chahte hain, eligibility check karna chahte hain, ya benefits jaanna chahte hain?",
      'en-IN': "You selected Worker Registration. Would you like to register for e-Shram, check eligibility, or learn about benefits?"
    },
    bmc: {
      'hi-IN': "Aapne Civic Complaint chuna hai. Aapki kya shikayat hai? Sadak, kachra, pani, nala, streetlight, ya kuch aur?",
      'en-IN': "You selected Civic Complaint. What is your complaint about? Road, garbage, water, drainage, streetlight, or something else?"
    },
    health: {
      'hi-IN': "Aapne Health aur Pension chuna hai. Kya aap Ayushman Bharat, Mahatma Phule Yojana, pension, ya kisi aur scheme ke baare mein jaanna chahte hain?",
      'en-IN': "You selected Health and Pension. Would you like to know about Ayushman Bharat, Mahatma Phule Yojana, pension, or any other scheme?"
    },
    skill_builder: {
      'hi-IN': "Aapne Skill Builder chuna hai! Main aapko naya hunar seekhne mein madad karunga. Aap kaunsi skill seekhna chahte hain? Jaise Gaadi chalana, Khana banana, Mobile repair, English bolna, Computer, Silai, Plumbing, ya Bijli ka kaam?",
      'en-IN': "You selected Skill Builder! I will help you learn a new skill. Which skill would you like to learn? For example: Driving, Cooking, Mobile Repair, English Speaking, Computer Basics, Tailoring, Plumbing, or Electrician work?"
    },
    labour_rights: {
      'hi-IN': "Aapne Mazdoor Adhikar aur Shikayat chuna hai. Main aapko aapke kanuni adhikar bata sakta hoon aur agar koi shikayat hai to Labour Union tak pahuncha sakta hoon. Aap kya karna chahte hain?",
      'en-IN': "You selected Labour Rights and Grievance. I can tell you about your legal rights and if you have any grievance, I can forward it to the Labour Union. What would you like to do?"
    }
  };

  return welcomes[module]?.[language] || welcomes[module]?.['hi-IN'] || getMainMenu(language);
}

module.exports = {
  generateResponse,
  getFollowUpQuestion,
  getMainMenu,
  getModuleWelcome
};
