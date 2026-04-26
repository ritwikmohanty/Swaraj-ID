/**
 * Agent 4: Haq & Shikayat (Rights Advocate) — Groq AI Extraction
 *
 * Uses LangChain + Groq Llama 3.3 70B to extract structured complaint
 * details from free-form Hindi/English voice notes or text messages.
 *
 * Three extraction modes:
 *   1. Complaint Extraction   → { type, description, contractorName, location, amountOwed }
 *   2. Rights Query Classifier → { topic, language }
 *   3. Intent Classifier       → 'file_complaint' | 'ask_rights' | 'track_complaint' | 'unknown'
 */

const { ChatGroq } = require('@langchain/groq');
const { StructuredOutputParser } = require('@langchain/core/output_parsers');
const { PromptTemplate } = require('@langchain/core/prompts');
const { RunnableSequence } = require('@langchain/core/runnables');
const { z } = require('zod');
const { COMPLAINT_TYPES } = require('./constants');

// ── Groq LLM Instance ───────────────────────────────────────────────

function getLLM() {
  if (!process.env.GROQ_API_KEY) return null;
  return new ChatGroq({
    apiKey: process.env.GROQ_API_KEY,
    model: 'llama-3.3-70b-versatile',
    temperature: 0.1
  });
}

// ── Schema: Complaint Extraction ─────────────────────────────────────

const complaintTypes = Object.keys(COMPLAINT_TYPES);

const complaintSchema = z.object({
  type: z.enum(complaintTypes).nullable().describe(
    'Category of complaint: underpayment, nonPayment, unsafe, harassment, childLabour, discrimination, noContract, overtime, wrongTermination, other. Return null if not clear.'
  ),
  description: z.string().nullable().describe(
    'Brief description of what happened, in the worker\'s own words. Return null if not provided.'
  ),
  contractorName: z.string().nullable().describe(
    'Name of the contractor, employer, or company involved. Return null if not mentioned.'
  ),
  location: z.string().nullable().describe(
    'Location or site where the incident occurred. Return null if not mentioned.'
  ),
  amountOwed: z.number().nullable().describe(
    'Amount of money owed or underpaid in rupees. Return null if not applicable or not mentioned.'
  ),
  durationDays: z.number().nullable().describe(
    'Number of days of unpaid work or violation duration. Return null if not mentioned.'
  ),
  severity: z.enum(['low', 'medium', 'high', 'critical']).describe(
    'Severity: low=minor issue, medium=financial loss, high=safety risk or large amount, critical=physical harm/child labour. Default to medium if unsure.'
  )
});

const complaintParser = StructuredOutputParser.fromZodSchema(complaintSchema);

const complaintPrompt = PromptTemplate.fromTemplate(
  `You are an AI that extracts complaint/grievance details from messages sent by Indian daily-wage workers.
Messages may be in Hindi (Roman), Hinglish, or English.

Common Hindi terms:
- paisa nahi diya = didn't pay, kam paisa = underpayment
- maara / peeta = physical abuse, gaali = verbal abuse
- helmet nahi / safety nahi = unsafe conditions
- bachche se kaam = child labour, bhed-bhaav = discrimination
- nikaal diya / nikaala = terminated, overtime ka paisa nahi = no overtime pay
- thekedaar/contractor, seth/boss, malik/owner
- site/jagah/construction

Complaint types: underpayment, nonPayment, unsafe, harassment, childLabour, discrimination, noContract, overtime, wrongTermination, other

Severity guide:
- low: minor inconvenience, small delay
- medium: financial loss (unpaid wages), contractual issues
- high: safety hazard, large financial loss (>10000), threats
- critical: physical violence, child labour, life-threatening conditions

{format_instructions}

Worker message: "{text}"

Return ONLY the JSON.`
);

// ── Schema: Rights Query ─────────────────────────────────────────────

const rightsQuerySchema = z.object({
  topic: z.string().nullable().describe(
    'The labour right or topic the worker is asking about (e.g., minimum wages, overtime, safety, maternity, pension). Return null if unclear.'
  ),
  language: z.enum(['hindi', 'english', 'hinglish']).describe(
    'Detected language of the query. Default to hinglish.'
  ),
  needsLegalRef: z.boolean().describe(
    'Whether the worker seems to need a specific legal reference or act number. Default to false.'
  )
});

const rightsQueryParser = StructuredOutputParser.fromZodSchema(rightsQuerySchema);

const rightsQueryPrompt = PromptTemplate.fromTemplate(
  `You are an AI that classifies rights-related queries from Indian daily-wage workers.
Messages may be in Hindi (Roman), Hinglish, or English.

Common topics workers ask about:
- minimum wages / nyuntam vetan
- overtime pay / extra kaam ka paisa
- safety equipment / helmet, harness
- weekly off / chutti
- accident compensation / hadsa muavza
- maternity benefit / pregnancy leave
- equal pay / barabar paisa
- child labour / bachche se kaam
- social security / e-Shram / pension
- PDS ration / ration card
- housing rights / SRA / ghar

{format_instructions}

Worker query: "{text}"

Return ONLY the JSON.`
);

// ── Intent Classifier ────────────────────────────────────────────────

/**
 * Detect what the worker wants to do in the rights context.
 * @returns {'file_complaint' | 'ask_rights' | 'track_complaint' | 'entitlements' | 'unknown'}
 */
function detectRightsIntent(text) {
  if (!text) return 'unknown';
  const t = text.toLowerCase();

  // File complaint patterns
  const complaintPatterns = [
    /\b(shikayat|complaint|grievance|report|darj|likhna|file|register complaint)\b/,
    /\b(paisa nahi|kam paisa|nahi diya|nahi mila|cheat|dhoka|fraud)\b/,
    /\b(maara|peeta|gaali|abuse|harass|dhamki|threat|misbehave)\b/,
    /\b(unsafe|khatre|danger|hadsa|accident|chot|injury)\b/,
    /\b(bachche|child labour|underage)\b/,
    /\b(nikaal diya|nikaala|terminated|fired|chhutti|suspend)\b/,
    /\b(bhed.?bhaav|discrimination|jaat|caste|gender)\b/,
    /\b(overtime nahi|extra kaam|zyada ghante|no contract|agreement nahi)\b/
  ];

  for (const p of complaintPatterns) {
    if (p.test(t)) return 'file_complaint';
  }

  // Track complaint patterns
  const trackPatterns = [
    /\b(track|status|kahan|kidhar|progress|update|meri shikayat)\b/,
    /\b(complaint\s*(number|id|status)|shikayat\s*(number|id|status))\b/,
    /\bCMP-\d+\b/i
  ];

  for (const p of trackPatterns) {
    if (p.test(t)) return 'track_complaint';
  }

  // Entitlements patterns
  const entitlementPatterns = [
    /\b(yojana|scheme|entitle|eligible|benefit|labh|sarkari)\b/,
    /\b(e.?shram|ration|pds|pension|ayushman|bocw|housing|sra)\b/,
    /\b(mujhe kya milega|kya mil sakta|konsi yojana)\b/
  ];

  for (const p of entitlementPatterns) {
    if (p.test(t)) return 'entitlements';
  }

  // Rights query patterns
  const rightsPatterns = [
    /\b(rights?|haq|adhikaar|kanoon|law|act|rule)\b/,
    /\b(minimum wage|nyuntam|overtime|chutti|safety|helmet)\b/,
    /\b(kya haq|kya right|mera haq|humara haq)\b/,
    /\b(pension|insurance|bima|compensation|muavza)\b/,
    /\b(batao|jaankari|information|guide|help|madad)\b/,
    /\b(maternity|pregnancy|mahila)\b/
  ];

  for (const p of rightsPatterns) {
    if (p.test(t)) return 'ask_rights';
  }

  return 'unknown';
}

/**
 * Quick regex-based complaint type detection (saves API calls).
 */
function quickDetectComplaintType(text) {
  if (!text) return null;
  const t = text.toLowerCase();

  const patterns = {
    nonPayment: /\b(paisa (hi )?nahi (diya|mila)|bilkul nahi|ek bhi nahi|not paid|zero payment)\b/,
    underpayment: /\b(kam paisa|under.?pay|kam diya|promised se kam|rate se kam|wo?rse rate)\b/,
    unsafe: /\b(unsafe|khatr|danger|helmet nahi|safety nahi|harness nahi|girne|fall|chot)\b/,
    harassment: /\b(maar|peet|gaali|abuse|harass|dhamki|threat|misbehav|badtameez)\b/,
    childLabour: /\b(bachch|child|under.?age|chota|14 saal|kam umr|minor)\b/,
    discrimination: /\b(bhed.?bhaav|discriminat|jaat|jaati|caste|gender|dharm|religion|aurat)\b/,
    noContract: /\b(contract nahi|agreement nahi|no contract|no agreement|likha nahi|letter nahi)\b/,
    overtime: /\b(overtime|extra (kaam|ghante)|zyada ghante|8 ghante|double rate nahi)\b/,
    wrongTermination: /\b(nikaal|terminat|fired|suspend|chhutti de di|hataya|removed|notice nahi)\b/
  };

  for (const [type, pattern] of Object.entries(patterns)) {
    if (pattern.test(t)) return type;
  }

  return null;
}

// ── Extraction Functions ─────────────────────────────────────────────

/**
 * Extract complaint details from worker's message.
 * @returns {{ type, description, contractorName, location, amountOwed, durationDays, severity }}
 */
async function extractComplaint(text) {
  const llm = getLLM();

  // Quick regex extraction first (saves API calls)
  const quickType = quickDetectComplaintType(text);
  const quickResult = {
    type: quickType,
    description: text,
    contractorName: quickExtractContractorName(text),
    location: quickExtractLocation(text),
    amountOwed: quickExtractAmount(text),
    durationDays: quickExtractDays(text),
    severity: quickType === 'childLabour' || quickType === 'harassment' ? 'critical' :
              quickType === 'unsafe' ? 'high' : 'medium'
  };

  // If we got a type from regex, that's usually enough
  if (quickResult.type && !llm) return quickResult;

  // Fall back to LLM for better extraction
  if (!llm) return quickResult;

  try {
    const chain = RunnableSequence.from([complaintPrompt, llm, complaintParser]);
    const result = await chain.invoke({
      text,
      format_instructions: complaintParser.getFormatInstructions()
    });

    return {
      type: result.type || quickResult.type || 'other',
      description: result.description || quickResult.description,
      contractorName: result.contractorName || quickResult.contractorName,
      location: result.location || quickResult.location,
      amountOwed: result.amountOwed || quickResult.amountOwed,
      durationDays: result.durationDays || quickResult.durationDays,
      severity: result.severity || quickResult.severity
    };
  } catch (err) {
    console.error('[Agent4:Groq] Complaint extraction error:', err.message);
    return quickResult;
  }
}

/**
 * Classify a rights query to find the relevant topic.
 * @returns {{ topic, language, needsLegalRef }}
 */
async function classifyRightsQuery(text) {
  const llm = getLLM();

  // Quick topic detection
  const quickTopic = quickDetectRightsTopic(text);
  const quickResult = {
    topic: quickTopic,
    language: /[a-z]/.test(text.toLowerCase()) ? 'hinglish' : 'hindi',
    needsLegalRef: /\b(law|act|kanoon|section|dhara|legal)\b/i.test(text)
  };

  if (!llm) return quickResult;

  try {
    const chain = RunnableSequence.from([rightsQueryPrompt, llm, rightsQueryParser]);
    const result = await chain.invoke({
      text,
      format_instructions: rightsQueryParser.getFormatInstructions()
    });

    return {
      topic: result.topic || quickResult.topic,
      language: result.language || quickResult.language,
      needsLegalRef: result.needsLegalRef ?? quickResult.needsLegalRef
    };
  } catch (err) {
    console.error('[Agent4:Groq] Rights query classification error:', err.message);
    return quickResult;
  }
}

// ── Quick Regex Extractors ───────────────────────────────────────────

function quickExtractContractorName(text) {
  if (!text) return null;
  // Patterns: "Sharma contractor", "thekedaar Rajesh", "malik ka naam XYZ"
  const patterns = [
    /(?:thekedaar|contractor|malik|seth|boss|company|builder)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i,
    /([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:thekedaar|contractor|malik|seth|boss|company|builder)/i,
    /(?:naam|name)\s+(?:hai|is|tha)?\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/i
  ];

  for (const p of patterns) {
    const match = text.match(p);
    if (match) return match[1].trim();
  }
  return null;
}

function quickExtractLocation(text) {
  if (!text) return null;
  const cities = ['mumbai', 'pune', 'delhi', 'bangalore', 'bengaluru', 'hyderabad', 'chennai',
    'kolkata', 'ahmedabad', 'surat', 'thane', 'navi mumbai', 'nagpur', 'nashik', 'aurangabad',
    'jaipur', 'lucknow', 'noida', 'gurgaon', 'gurugram', 'faridabad', 'ghaziabad'];

  const t = text.toLowerCase();
  for (const city of cities) {
    if (t.includes(city)) return city.charAt(0).toUpperCase() + city.slice(1);
  }

  // Site-based: "Andheri site pe", "Bandra mein"
  const siteMatch = text.match(/([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+(?:site|mein|pe|par|ka|ki|ke)/i);
  if (siteMatch) return siteMatch[1].trim();

  return null;
}

function quickExtractAmount(text) {
  if (!text) return null;
  const match = text.match(/(?:rs\.?|rupay|rupee|₹)\s*(\d[\d,]*)/i) ||
                text.match(/(\d[\d,]*)\s*(?:rupay|rs|rupee|₹|din ka|ka paisa)/i);

  if (match) return parseInt(match[1].replace(/,/g, ''), 10);
  return null;
}

function quickExtractDays(text) {
  if (!text) return null;
  const match = text.match(/(\d+)\s*(?:din|day|days|dino)/i);
  if (match) return parseInt(match[1], 10);
  return null;
}

function quickDetectRightsTopic(text) {
  if (!text) return null;
  const t = text.toLowerCase();

  const topics = {
    'minimum_wages': /\b(minimum wage|nyuntam|kam paisa|kitna milna chahiye|rate)\b/,
    'overtime': /\b(overtime|extra ghante|8 ghante|zyada kaam)\b/,
    'safety': /\b(safety|suraksha|helmet|harness|site safety)\b/,
    'weekly_off': /\b(chutti|weekly off|rest day|leave|hafta)\b/,
    'accident_compensation': /\b(accident|hadsa|chot|injury|muavza|compensation)\b/,
    'maternity': /\b(maternity|pregnancy|pregnant|garbh|mahila)\b/,
    'equal_pay': /\b(equal pay|barabar|same work|aurat.*paisa|gender.*pay)\b/,
    'child_labour': /\b(child|bachch|underage|14 saal)\b/,
    'social_security': /\b(e.?shram|pension|insurance|bima|social security)\b/,
    'pds_ration': /\b(ration|pds|khaad|grain|chawal|atta|card)\b/,
    'housing': /\b(ghar|housing|sra|flat|transit|makaan)\b/,
    'contract': /\b(contract|agreement|niyu?kti|appointment|letter)\b/
  };

  for (const [topic, pattern] of Object.entries(topics)) {
    if (pattern.test(t)) return topic;
  }

  return null;
}

module.exports = {
  detectRightsIntent,
  extractComplaint,
  classifyRightsQuery,
  quickDetectComplaintType,
  quickExtractContractorName,
  quickExtractLocation,
  quickExtractAmount,
  quickExtractDays,
  quickDetectRightsTopic
};
