/**
 * Agent 1: Kaam Dhundo (Job Finder) — Groq AI Extraction
 *
 * Uses LangChain + Groq Llama 3.3 70B to extract structured data
 * from free-form Hindi/English voice notes or text messages.
 *
 * Two extraction modes:
 *   1. Worker Job Search  → { city, skill }
 *   2. Contractor Demand  → { city, skill, count, budget }
 */

const { ChatGroq } = require('@langchain/groq');
const { StructuredOutputParser } = require('@langchain/core/output_parsers');
const { PromptTemplate } = require('@langchain/core/prompts');
const { RunnableSequence } = require('@langchain/core/runnables');
const { z } = require('zod');
const { normalizeSkill, normalizeCity } = require('./constants');

// ── Groq LLM Instance ───────────────────────────────────────────────

function getLLM() {
  if (!process.env.GROQ_API_KEY) return null;
  return new ChatGroq({
    apiKey: process.env.GROQ_API_KEY,
    model: 'llama-3.3-70b-versatile',
    temperature: 0.1
  });
}

// ── Schema: Worker Job Search ────────────────────────────────────────

const jobSearchSchema = z.object({
  city: z.string().nullable().describe('City where the worker wants to find a job. Return null if not mentioned.'),
  skill: z.string().nullable().describe('Type of work the worker is looking for (e.g., painting, plumbing, construction). Return null if not mentioned.'),
  urgency: z.enum(['today', 'tomorrow', 'this_week', 'anytime']).describe('When the worker wants to work. Default to "anytime" if not specified.')
});

const jobSearchParser = StructuredOutputParser.fromZodSchema(jobSearchSchema);

const jobSearchPrompt = PromptTemplate.fromTemplate(
  `You are an AI that extracts job search intent from messages sent by Indian daily‑wage workers.
Messages may be in Hindi (Roman), Hinglish, or English.

Common Hindi terms:
- kaam / naukri / job = work
- chahiye / dhundo / batao = want / find / tell
- kal = tomorrow, aaj = today, hafte = week
- shehar / city names in Hindi  
- mistri = mason, rang = paint, bijli = electrical, nalon/paani = plumbing

Extract the city and skill the worker is asking about.
If the worker just says "kaam chahiye" without details, return null for both.

{format_instructions}

Worker message: "{text}"

Return ONLY the JSON.`
);

// ── Schema: Contractor Demand ────────────────────────────────────────

const contractorDemandSchema = z.object({
  city: z.string().nullable().describe('City where workers are needed. Return null if not mentioned.'),
  skill: z.string().nullable().describe('Type of workers needed (e.g., painter, mason, welder). Return null if not mentioned.'),
  count: z.number().nullable().describe('How many workers are needed. Return null if not mentioned.'),
  budget: z.number().nullable().describe('Daily wage offered in rupees per day. Return null if not mentioned.'),
  jobDate: z.string().nullable().describe('When the workers are needed (YYYY-MM-DD format). Return null if not mentioned.')
});

const contractorDemandParser = StructuredOutputParser.fromZodSchema(contractorDemandSchema);

const contractorDemandPrompt = PromptTemplate.fromTemplate(
  `You are an AI that extracts job posting details from messages sent by Indian contractors/thekedaars.
Messages may be in Hindi (Roman), Hinglish, or English.

Common Hindi terms:
- chahiye = need, mazdoor/worker/labour = workers
- din ka rate / daily = daily wage, hazaar/hazar = thousand
- kal = tomorrow, aaj = today, parson = day after
- mistri/mason, painter/rang, bijli/electrician, plumber/nalon

Extract the demand details: city, skill, number of workers needed, and budget per day.

{format_instructions}

Contractor message: "{text}"

Return ONLY the JSON.`
);

// ── Intent Classifier: Worker vs Contractor ──────────────────────────

/**
 * Detect if the speaker is a contractor posting a demand 
 * or a worker searching for a job.
 * @returns {'contractor' | 'worker'}
 */
function detectJobRole(text) {
  if (!text) return 'worker';
  const t = text.toLowerCase();

  // Contractor signals: "chahiye" + worker-noun, hiring, demand, post
  const contractorPatterns = [
    /\b(mazdoor|worker|labour|painter|mistri|plumber|electrician|carpenter|welder|helper)\s+(chahiye|chahie|chaiye|de do|bhejo|bhejdo)\b/,
    /\b(chahiye|chahie|chaiye)\s+\d+\s*(mazdoor|worker|labour|painter|mistri|aadmi|log)\b/,
    /\b\d+\s*(mazdoor|worker|labour|painter|mistri|aadmi|log)\s+(chahiye|chahie|chaiye|de do|bhejo)\b/,
    /\b(hiring|hire|recruit|vacancy\s+post|demand\s+post|post\s+demand|opening\s+create)\b/,
    /\b(mujhe|humein|mere\s+liye)\s+\d+\s*(mazdoor|worker|labour|painter)\b/,
    /\b(theka|contract|site\s+pe|construction\s+site)\b.*\b(chahiye|chahie|chaiye|bhejo)\b/
  ];

  for (const p of contractorPatterns) {
    if (p.test(t)) return 'contractor';
  }

  // Worker signals: self-referential job search
  const workerPatterns = [
    /\b(mujhe|mera|apna|main)\s+(kaam|job|naukri)\b/,
    /\b(kaam|job|naukri)\s+(chahiye|dhundo|batao|milega)\b/,
    /\b(kahan|kidhar)\s+(kaam|job)\b/,
    /\b(koi\s+kaam|available\s+job|open\s+job|site\s+available)\b/
  ];

  for (const p of workerPatterns) {
    if (p.test(t)) return 'worker';
  }

  return 'worker'; // Default: treat as worker searching
}

// ── Extraction Functions ─────────────────────────────────────────────

/**
 * Extract job search parameters from worker's message.
 * @returns {{ city: string|null, skill: string|null, urgency: string }}
 */
async function extractJobSearch(text) {
  const llm = getLLM();

  // Quick regex extraction first (saves API calls)
  const quickResult = quickExtractJobSearch(text);
  if (quickResult.city && quickResult.skill) {
    return quickResult;
  }

  // Fall back to LLM if both fields aren't captured
  if (!llm) return quickResult;

  try {
    const chain = RunnableSequence.from([jobSearchPrompt, llm, jobSearchParser]);
    const result = await chain.invoke({
      text,
      format_instructions: jobSearchParser.getFormatInstructions()
    });

    return {
      city: normalizeCity(result.city) || quickResult.city,
      skill: normalizeSkill(result.skill) || quickResult.skill,
      urgency: result.urgency || 'anytime'
    };
  } catch (err) {
    console.error('[Agent1:Groq] Job search extraction error:', err.message);
    return quickResult;
  }
}

/**
 * Extract contractor demand details from message.
 * @returns {{ city, skill, count, budget, jobDate }}
 */
async function extractContractorDemand(text) {
  const llm = getLLM();

  // Quick regex extraction
  const quickResult = quickExtractDemand(text);

  if (!llm) return quickResult;

  try {
    const chain = RunnableSequence.from([contractorDemandPrompt, llm, contractorDemandParser]);
    const result = await chain.invoke({
      text,
      format_instructions: contractorDemandParser.getFormatInstructions()
    });

    return {
      city: normalizeCity(result.city) || quickResult.city,
      skill: normalizeSkill(result.skill) || quickResult.skill,
      count: result.count || quickResult.count,
      budget: result.budget || quickResult.budget,
      jobDate: result.jobDate || quickResult.jobDate
    };
  } catch (err) {
    console.error('[Agent1:Groq] Contractor demand extraction error:', err.message);
    return quickResult;
  }
}

// ── Quick Regex Extractors (no API call needed) ──────────────────────

function quickExtractJobSearch(text) {
  if (!text) return { city: null, skill: null, urgency: 'anytime' };
  const t = text.toLowerCase();
  const { CITY_ALIASES, SKILL_ALIASES } = require('./constants');

  let city = null;
  let skill = null;
  let urgency = 'anytime';

  // City detection
  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    if (t.includes(alias)) { city = canonical; break; }
  }

  // Skill detection
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    if (t.includes(alias)) { skill = canonical; break; }
  }

  // Urgency detection
  if (/\b(aaj|today|abhi)\b/.test(t)) urgency = 'today';
  else if (/\b(kal|tomorrow)\b/.test(t)) urgency = 'tomorrow';
  else if (/\b(hafte|week|is hafte)\b/.test(t)) urgency = 'this_week';

  return { city, skill, urgency };
}

function quickExtractDemand(text) {
  if (!text) return { city: null, skill: null, count: null, budget: null, jobDate: null };
  const t = text.toLowerCase();
  const { CITY_ALIASES, SKILL_ALIASES } = require('./constants');

  let city = null;
  let skill = null;
  let count = null;
  let budget = null;
  let jobDate = null;

  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    if (t.includes(alias)) { city = canonical; break; }
  }

  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    if (t.includes(alias)) { skill = canonical; break; }
  }

  // Count: "5 workers", "paanch mazdoor"
  const countMatch = t.match(/(\d+)\s*(mazdoor|worker|labour|painter|mistri|aadmi|log|helper)/);
  if (countMatch) count = parseInt(countMatch[1], 10);

  // Budget: "1000 rupay", "Rs 800"
  const budgetMatch = t.match(/(?:rs\.?|rupay|rupee|₹)\s*(\d+)/i) || t.match(/(\d{3,5})\s*(?:din|day|daily|per\s*day|rupay|rs)/i);
  if (budgetMatch) budget = parseInt(budgetMatch[1], 10);

  // Date: tomorrow → calculate
  const d = new Date();
  if (/\b(kal|tomorrow)\b/.test(t)) {
    d.setDate(d.getDate() + 1);
    jobDate = d.toISOString().slice(0, 10);
  } else if (/\b(parson|day after)\b/.test(t)) {
    d.setDate(d.getDate() + 2);
    jobDate = d.toISOString().slice(0, 10);
  } else if (/\b(aaj|today)\b/.test(t)) {
    jobDate = d.toISOString().slice(0, 10);
  }

  return { city, skill, count, budget, jobDate };
}

module.exports = {
  detectJobRole,
  extractJobSearch,
  extractContractorDemand,
  quickExtractJobSearch,
  quickExtractDemand
};
