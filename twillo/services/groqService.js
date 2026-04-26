/**
 * Groq AI Service
 * Uses Llama 3.3 70B Versatile for civic assistance responses.
 * Free tier: https://console.groq.com
 */

const Groq = require('groq-sdk');
const sraData = require('../data/sra_housing.json');
const pdsData = require('../data/pds_ration.json');
const eshramData = require('../data/eshram_worker.json');
const bmcData = require('../data/bmc_grievance.json');
const healthData = require('../data/health_pension.json');

const MODEL = 'llama-3.3-70b-versatile';
const MAX_RESPONSE_CHARS = 350;
const MIN_CLEAN_LENGTH = 10;

let groqClient = null;

function getClient() {
  if (!process.env.GROQ_API_KEY) return null;
  if (!groqClient) {
    groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  }
  return groqClient;
}

/**
 * Get module-specific data block for the LLM prompt.
 */
function getDataBlockForModule(module) {
  switch (module) {
    case 'sra':
      return `### SRA Housing Data:\nEligibility: ${JSON.stringify(sraData.eligibility, null, 2)}\nCommon Issues: ${JSON.stringify(sraData.common_issues, null, 2)}\nLegal Template: ${JSON.stringify(sraData.legal_notice_template, null, 2)}`;
    case 'pds':
      return `### PDS Ration Data:\nCard Types: ${JSON.stringify(pdsData.card_types, null, 2)}\nCommon Complaints: ${JSON.stringify(pdsData.common_complaints, null, 2)}`;
    case 'eshram':
      return `### e-Shram Data:\nEligibility: ${JSON.stringify(eshramData.eligibility, null, 2)}\nRegistration Flow: ${JSON.stringify(eshramData.registration_flow, null, 2)}\nBenefits: ${JSON.stringify(eshramData.benefits, null, 2)}\nOccupation Categories: ${JSON.stringify(eshramData.occupation_categories, null, 2)}`;
    case 'bmc':
      return `### BMC Grievance Data:\nComplaint Categories: ${JSON.stringify(bmcData.complaint_categories, null, 2)}\nHelplines: ${JSON.stringify(bmcData.helplines, null, 2)}`;
    case 'health':
      return `### Health and Pension Schemes:\n${JSON.stringify(healthData.schemes, null, 2)}`;
    default:
      return `### Available Modules:\n- SRA (Housing): ${sraData.description}\n- PDS (Ration): ${pdsData.description}\n- e-Shram (Worker Registration): ${eshramData.description}\n- BMC (Civic Complaints): ${bmcData.description}\n- Health & Pension: ${healthData.description}`;
  }
}

/**
 * Get intent-specific instruction for the model.
 */
function getIntentInstruction(intent, module) {
  const instructions = {
    // SRA
    sra_eligibility: 'The caller is asking about SRA housing eligibility. Check their details against criteria and give a clear yes/no with reasoning.',
    sra_builder_delay: 'The caller has a builder delay issue. Provide the exact complaint process, helpline, and legal section.',
    sra_documents: 'The caller needs to know required documents. List them clearly.',
    sra_transit: 'The caller was not given transit accommodation. Explain their rights and complaint process.',
    sra_flat_quality: 'The caller has flat quality issues. Explain how to complain to builder and MahaRERA.',
    sra_legal: 'The caller needs a legal notice. Ask for required details: builder name, their name, address, and issue.',
    // PDS
    pds_entitlement: 'The caller is asking about ration entitlements. State the quantity and price based on their card type.',
    pds_short_quantity: 'The caller is not getting full ration. Explain how to file a complaint.',
    pds_quality: 'The caller received bad quality grain. Explain the complaint process with evidence.',
    pds_shop_closed: 'The FPS shop is not opening. Explain who to report to.',
    pds_card_issue: 'The caller has a ration card problem. Guide them on how to fix it.',
    pds_complaint: 'The caller wants to file a formal PDS complaint. Collect their details.',
    // e-Shram
    eshram_register: 'The caller wants to register for e-Shram. Guide them through the steps.',
    eshram_eligibility: 'The caller is asking if they are eligible for e-Shram. Check against criteria.',
    eshram_benefits: 'The caller wants to know e-Shram benefits. List the key benefits.',
    eshram_documents: 'The caller needs document info for e-Shram. List the 3 required items.',
    eshram_occupation: 'The caller needs to identify their occupation category. Help them choose.',
    // BMC
    bmc_pothole: 'The caller is reporting a pothole. Collect location and register complaint.',
    bmc_garbage: 'The caller has a garbage/cleanliness issue. Collect area and register.',
    bmc_water: 'The caller has a water supply problem. Collect details and register.',
    bmc_drainage: 'The caller has drainage/sewage blockage. This is urgent. Collect location.',
    bmc_streetlight: 'The caller reports a broken streetlight. Collect road/area info.',
    bmc_encroachment: 'The caller reports encroachment. Collect location details.',
    bmc_building_danger: 'URGENT: The caller reports a dangerous building. Prioritize safety. Collect location immediately.',
    bmc_mosquito: 'The caller reports mosquito problem. Collect area for fogging.',
    // Health
    health_ayushman: 'The caller asks about Ayushman Bharat. Explain coverage and how to check eligibility.',
    health_mjpjay: 'The caller asks about Mahatma Phule Yojana. Explain coverage and eligibility.',
    health_pension: 'The caller asks about old age pension. Explain amount, eligibility, and how to apply.',
    health_widow: 'The caller asks about widow/niradhar pension. Explain eligibility and amount.',
    health_shram_yogi: 'The caller asks about PM Shram Yogi Mandhan pension. Explain contribution and benefit.',
    health_denied: 'The caller was denied treatment or charged illegally. Help draft a compliance notice.',
    // Common
    emergency: 'URGENT situation. Provide emergency numbers (108, 1916) and offer to connect to department.'
  };

  return instructions[intent] || `The caller needs help with ${module || 'civic services'}. Answer using the data provided.`;
}

/**
 * Build system prompt for the civic assistant.
 */
function buildSystemPrompt(language, intent, module) {
  const langNote = language === 'en-IN'
    ? 'Reply in English only, in a way that can be read aloud by TTS.'
    : 'Reply in Hindi only (Roman script, not Devanagari), in a way that can be read aloud by TTS.';

  const dataBlock = getDataBlockForModule(module);
  const intentLine = getIntentInstruction(intent, module);

  return `You are a Voice-Based Civic Assistant for Maharashtra's informal citizens. You help with housing (SRA), ration (PDS), worker registration (e-Shram), civic complaints (BMC), and healthcare/pension schemes.

## Rules
- Answer in 2-3 short sentences. Use ONLY facts from the data below.
- Be empathetic but concise — the caller is on a phone call.
- Always mention relevant helpline numbers when available.
- Do not say hello or greet again. Do not say "as per the data".
- Do NOT include "Kya main SMS bhejoon?" — that is asked separately.
- If you need more info from the caller, ask ONE specific question.
- For complaints, try to collect: name, location/ward, and issue details.
- Output plain text only: no markdown, no bullet points, no labels, no asterisks.

${langNote}

## This turn
${intentLine}

${dataBlock ? `## Reference Data\n${dataBlock}` : ''}`;
}

/**
 * Stricter cleaning for TTS: strip markdown, fix XML-unsafe chars, cap length.
 */
function cleanAIOutput(content) {
  if (!content || typeof content !== 'string') return '';
  let out = content
    .replace(/#+/g, ' ')
    .replace(/\*+/g, ' ')
    .replace(/[-•·]\s*/g, ' ')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/</g, ' ')
    .replace(/>/g, ' ')
    .trim();
  return out.slice(0, MAX_RESPONSE_CHARS);
}

/**
 * Get AI response from Groq Llama 3.3 70B Versatile.
 * @param {string} userMessage - What the caller said (transcribed speech)
 * @param {string} language - 'hi-IN' or 'en-IN'
 * @param {Array} transcript - Recent conversation [{ role, text }, ...]
 * @param {string} intent - Recognized intent
 * @param {string} module - Active module (sra, pds, eshram, bmc, health)
 * @returns {Promise<string|null>} - Response text or null on error/disabled/unusable
 */
async function getAIResponse(userMessage, language = 'hi-IN', transcript = [], intent = 'unknown', module = null) {
  const client = getClient();
  if (!client) return null;

  const systemPrompt = buildSystemPrompt(language, intent, module);

  const messages = [
    { role: 'system', content: systemPrompt }
  ];

  const recent = transcript.slice(-4);
  for (const entry of recent) {
    messages.push({
      role: entry.role === 'user' ? 'user' : 'assistant',
      content: entry.text
    });
  }

  const userContent = `${userMessage}\n\nReply in 2-3 short sentences only. No preamble. No markdown.`;
  messages.push({ role: 'user', content: userContent });

  try {
    const completion = await client.chat.completions.create({
      model: MODEL,
      messages,
      max_tokens: 200,
      temperature: 0.15
    });

    const content = completion.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') return null;

    const cleaned = cleanAIOutput(content);
    if (cleaned.length < MIN_CLEAN_LENGTH) return null;

    return cleaned;
  } catch (err) {
    console.error('[Groq] Error:', err.message);
    return null;
  }
}

function isEnabled() {
  return Boolean(process.env.GROQ_API_KEY);
}

module.exports = {
  getAIResponse,
  isEnabled,
  MODEL
};
