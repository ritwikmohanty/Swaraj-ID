/**
 * Worker LangChain AI Service (Group/Toli Architecture)
 * Uses Groq Llama 3.3 70B via LangChain to extract structured JSON data
 * from supervisor voice notes for Phase 1 (Onboarding) and Phase 2 (Rating).
 */

const { ChatGroq } = require("@langchain/groq");
const { StructuredOutputParser } = require("@langchain/core/output_parsers");
const { PromptTemplate } = require("@langchain/core/prompts");
const { RunnableSequence } = require("@langchain/core/runnables");
const { z } = require("zod");

// Initialize LangChain Groq Client
function getLLM() {
  if (!process.env.GROQ_API_KEY) return null;
  return new ChatGroq({
    apiKey: process.env.GROQ_API_KEY,
    model: "llama-3.3-70b-versatile",
    temperature: 0.1,
  });
}

// ── Agent A: Toli / Group Registration Extraction ──────────────────

const registrationSchema = z.object({
  toliName: z.string().nullable().describe("The name of the gang or toli if mentioned. Return null if not mentioned."),
  workers: z.array(z.object({
    name: z.string().describe("The name of the worker. Can be a partial name."),
    phone: z.string().describe("The phone number of the worker. MUST handle numbers spoken as Hindi words (e.g. 'nau sau' -> 900, 'shunya' -> 0). Always format as a continuous string of digits without spaces. If the number is incomplete (e.g. only 5 digits spoken), just extract those. If no number is mentioned for the worker, return an empty string ''.")
  })).describe("List of workers mentioned in the voice note"),
  siteLocation: z.string().nullable().describe("The location or name of the construction site if mentioned. Return null if not mentioned.")
});

const registrationParser = StructuredOutputParser.fromZodSchema(registrationSchema);

const registrationPrompt = PromptTemplate.fromTemplate(`
You are an expert data extraction assistant for informal labor in India.
A supervisor is dictating a voice note in Hindi/English to register a new gang (toli) of workers.
Extract the relevant structured data. 

Edge cases to handle:
1. Numbers spoken in Hindi words (e.g. "nau sau" -> 900, "shunya" -> 0, "ek do teen" -> 123).
2. Partial names (e.g., just "Raju").
3. Missing phone numbers (output an empty string "" for the phone).
4. Incomplete phone numbers (just extract the digits the person spoke).

Voice Note Transcript:
"{transcript}"

{format_instructions}
`);

/**
 * Agent A: Parses a supervisor's voice note to extract a list of workers for a new Toli.
 * @param {string} transcript - The transcribed voice note
 * @returns {Promise<Object>}
 */
async function extractToliRegistration(transcript) {
  const llm = getLLM();
  if (!llm) return null;

  try {
    const chain = RunnableSequence.from([
      registrationPrompt,
      llm,
      registrationParser
    ]);

    const result = await chain.invoke({
      transcript,
      format_instructions: registrationParser.getFormatInstructions()
    });

    return result;
  } catch (error) {
    console.error("[LangChain] Toli Registration extraction failed:", error.message);
    return null;
  }
}

// ── Agent B: Evening Toli Rating Extraction ────────────────────────

const ratingSchema = z.object({
  toliName: z.string().nullable().describe("The name of the gang, toli, site, or worker being rated. If missing, return null."),
  skillTag: z.string().nullable().describe("The specific skill or task they are being rated on (e.g. 'Concrete Pouring'). If missing, return null."),
  skillScore: z.number().nullable().describe("The score given for their skill from 0 to 100. If no exact number is given, return null."),
  safetyScore: z.number().nullable().describe("The score given for safety from 0 to 100. If no exact number is given, return null."),
  clarificationNeeded: z.string().nullable().describe("If any of the 4 required fields above (toliName, skillTag, skillScore, safetyScore) are missing or ambiguous from the transcript, return a short, polite ONE-SENTENCE question in conversational Hindi to ask the supervisor for the missing piece. If all fields are clearly present, return null.")
});

const ratingParser = StructuredOutputParser.fromZodSchema(ratingSchema);

const ratingPrompt = PromptTemplate.fromTemplate(`
You are an expert data extraction assistant for informal labor in India.
A supervisor is dictating a voice note at the end of the shift to rate a gang (toli).
Extract the relevant structured rating data. Note that scores are out of 100.

Rules:
1. If they say a word representing a number in Hindi (like "nabbe" for 90, "shunya" for 0), convert it to a number.
2. If ANY crucial field (toli name, skill category, skill score, or safety score) is entirely missing from the transcript, do NOT guess. Set that field to null.
3. If any field is null, you MUST populate the 'clarificationNeeded' string with a brief polite Hindi question asking ONLY for what is missing. For example: "Safety score bataiye" or "Kaunse toli ka rating hai?".
4. If ALL fields are perfectly extracted, set 'clarificationNeeded' to null.

{context_block}

Current Voice Note Transcript:
"{transcript}"

{format_instructions}
`);

/**
 * Agent B: Parses a supervisor's evening voice note to extract rating scores.
 * @param {string} transcript - The transcribed voice note
 * @param {string} [previousContext] - Optional previous conversation text if doing a correction loop
 * @returns {Promise<Object>} 
 */
async function extractToliRating(transcript, previousContext = "") {
  const llm = getLLM();
  if (!llm) return null;

  try {
    const chain = RunnableSequence.from([
      ratingPrompt,
      llm,
      ratingParser
    ]);

    const context_block = previousContext
      ? `Previous Conversation Context:\n"${previousContext}"\nUse this context to fill in any missing information in the current voice note.`
      : "";

    const result = await chain.invoke({
      transcript,
      context_block,
      format_instructions: ratingParser.getFormatInstructions()
    });

    return result;
  } catch (error) {
    console.error("[LangChain] Toli Rating extraction failed:", error.message);
    return null;
  }
}

// ── 5-Agent Worker Intent Classifier ─────────────────────────────────

/**
 * Detect which of the 5 agents a worker's free-form message maps to.
 * Returns: 'job_finder' | 'wage_protector' | 'safety_guardian' | 'rights_advocate' | 'skill_builder' | 'unknown'
 */
function detectWorkerIntent(text) {
  if (!text || typeof text !== 'string') return 'unknown';
  const t = text.toLowerCase().trim();

  // Agent 1: Job Finder
  if (/\b(kaam chahiye|job|naukri|kahan jaaun|kaam batao|job batao|chowk|migration|kaam dhundo|site|vacancy|opening)\b/.test(t)) return 'job_finder';

  // Agent 2: Wage Protector (daily log, registration, dispute, summary, wages)
  if (/\b(paisa|paise|wage|payment|dues|baaki|nahi mila|nahi diya|unpaid|overtime)\b/.test(t)) return 'wage_protector';
  if (/\b(register|naam|sign.?up|naya|pehli baar)\b/.test(t)) return 'wage_protector';
  if (/\b(kaam kiya|ghante|hours|log|darj|work done|aaj ka kaam)\b/.test(t)) return 'wage_protector';
  if (/\b(mahine|month|hisaab|summary|kamaai|earnings)\b/.test(t)) return 'wage_protector';
  if (/\b(kitna mila|payslip|slip)\b/.test(t)) return 'wage_protector';

  // Agent 3: Safety & Health Guardian
  if (/\b(safety|suraksha|accident|chot|injury|garmi|heat|helmet|ppe|clinic|hospital|health|swasthya|dawai|bimaar|sick|dard)\b/.test(t)) return 'safety_guardian';
  if (/\b(khatre|danger|risk|pollution|pradooshan)\b/.test(t)) return 'safety_guardian';

  // Agent 4: Rights & Grievance Advocate
  if (/\b(yojana|scheme|entitlement|benefit|pension|ration|eshram|bocw|bima|insurance)\b/.test(t)) return 'rights_advocate';
  if (/\b(haq|right|grievance|shikayat|complaint|rti|labour.?code|kanoon|law)\b/.test(t)) return 'rights_advocate';
  if (/\b(contract|theka|thekedaar)\b/.test(t)) return 'rights_advocate';

  // Agent 5: Skill Builder & Score Master (explicit voice triggers + generic)
  if (/\b(mera score batao|skill sikhao|proof bhejo)\b/.test(t)) return 'skill_builder';
  if (/\b(score|swaraj|blockchain|skill|sikhao|learn|training|certificate|proof|qr|pehchaan|verify|identity|wallet|batao|bhejo|seekh|lesson|quiz|recover|kho gaya|lost phone|micro.?lesson|course)\b/.test(t)) return 'skill_builder';

  return 'unknown';
}

// ── Legacy Compatibility / Routing Helpers ───────────────────────────

/**
 * Detect if the message is a Registration or a Rating.
 */
function detectSupervisorIntent(speech) {
  if (!speech) return 'unknown';
  const text = speech.toLowerCase();

  // Registration-specific keywords (Toli Creation)
  const regKws = ['naya', 'new', 'register', 'add worker', 'naya gang', 'nayi toli', 'shamil'];
  if (regKws.some(kw => text.includes(kw))) return 'registration';

  // Rating-specific keywords (Evening Assessment)
  const ratingKws = ['rate', 'mark', 'score', 'number', 'point', 'kaam kiya', 'achha kaam', 'kharaab', 'excellent', 'bekaar', 'kaisa kiya', 'safety', 'skill', 'aaj ka'];
  if (ratingKws.some(kw => text.includes(kw))) return 'rating';

  // Fallbacks: if they mention worker properties without "naya"
  if (text.includes('aadmi') && !text.includes('kaam')) return 'registration';
  if (text.includes('gang') || text.includes('toli')) {
    // If they say 'toli/gang' but mention 'aaj', 'kaam', etc., it's a rating. Else assume rating for safety.
    if (text.includes('aaj') || text.includes('kaam')) return 'rating';
  }

  // If we can't tell, default to unknown
  return 'unknown';
}

function isWageDispute(text) {
  if (!text || typeof text !== 'string') return false;
  const t = text.toLowerCase();
  return /\b(paisa|paise|wage|payment|dues|baaki|nahi mila|nahi diya|unpaid)\b/.test(t) ||
    /paisa nahi|paisa baaki|mujhe paisa/.test(t);
}

function isMonthlySummary(text) {
  if (!text || typeof text !== 'string') return false;
  const t = text.toLowerCase();
  return /\b(mahine|month|hisaab|summary|kamaai|earnings|kaam kitna)\b/.test(t) ||
    /mahine ka hisaab|monthly/.test(t);
}

function isEntitlementCheck(text) {
  if (!text || typeof text !== 'string') return false;
  const t = text.toLowerCase();
  return /\b(yojana|scheme|entitlement|benefit|pension|ration|eshram|bocw)\b/.test(t) ||
    /kaunsi yojana|yojana kya/.test(t);
}

async function extractName(text) {
  if (!text || typeof text !== 'string') return null;
  const t = text.trim();
  if (t.length < 2) return null;
  const words = t.split(/\s+/);
  if (words.length === 1) return words[0];
  return words.slice(0, 3).join(' ');
}

async function extractCity(text) {
  if (!text || typeof text !== 'string') return null;
  const cities = ['mumbai', 'pune', 'delhi', 'bangalore', 'hyderabad', 'chennai', 'kolkata', 'nagpur', 'nashik'];
  const t = text.toLowerCase().trim();
  for (const c of cities) {
    if (t.includes(c)) return c.charAt(0).toUpperCase() + c.slice(1);
  }
  const m = t.match(/([a-z]{3,})\s*(?:mein|me|par)?/i);
  return m ? m[1].trim() : t.slice(0, 30);
}

async function extractWorkType(text) {
  if (!text || typeof text !== 'string') return 'general';
  const t = text.toLowerCase();
  if (/construction|building|nirman|mistri/.test(t)) return 'construction';
  if (/painting|painter/.test(t)) return 'painting';
  if (/plumb|plumber/.test(t)) return 'plumbing';
  if (/electric|bijli/.test(t)) return 'electrical';
  if (/domestic|ghar|housemaid|cook|cleaner/.test(t)) return 'domestic';
  if (/drive|driver/.test(t)) return 'driving';
  return 'general';
}

const numMap = { ek: 1, do: 2, teen: 3, char: 4, paanch: 5, chhe: 6, saat: 7, aath: 8, aat: 8, nau: 9, das: 10, gyara: 11, baara: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnnis: 19, bees: 20, sau: 100, hazar: 1000, shunya: 0, zero: 0 };
async function extractNumber(text, type) {
  if (!text || typeof text !== 'string') return null;
  const digits = text.replace(/\D/g, '');
  if (digits.length > 0) {
    const n = parseInt(digits, 10);
    if (type === 'hours' && n >= 1 && n <= 24) return n;
    if (type === 'rate' && n >= 10 && n <= 10000) return n;
    if (type === 'days' && n >= 1 && n <= 365) return n;
    return n;
  }
  const t = text.toLowerCase();
  for (const [word, val] of Object.entries(numMap)) {
    if (t.includes(word)) {
      const m = t.match(new RegExp(word + '\\s*(?:ghante|hours?|ghanta)?', 'i'));
      if (m) return val;
    }
  }
  return null;
}

async function getWorkerAIResponse(text, context, workerInfo = {}, history = []) {
  const llm = getLLM();
  if (!llm) return null;
  try {
    const hist = history.slice(-4).map(h => `${h.role}: ${h.text}`).join('\n');
    const msg = `You are a helpful assistant for daily wage workers in India. Answer in simple Hindi (Roman script). Keep replies under 100 words.\n\nWorker: ${workerInfo.name || 'Unknown'}. City: ${workerInfo.city || 'Unknown'}.\n\nRecent chat:\n${hist || 'None'}\n\nUser says: ${text}\n\nReply helpfully:`;
    const res = await llm.invoke(msg);
    return res?.content?.toString?.() || null;
  } catch (e) {
    return null;
  }
}

module.exports = {
  extractToliRegistration,
  extractToliRating,
  detectSupervisorIntent,
  detectWorkerIntent,
  isWageDispute,
  isMonthlySummary,
  isEntitlementCheck,
  extractName,
  extractCity,
  extractWorkType,
  extractNumber,
  getWorkerAIResponse
};
