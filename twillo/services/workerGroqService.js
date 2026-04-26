/**
 * Worker Groq AI Service
 * Full Production Merge:
 * - Flow-based IVR engine (5 flows)
 * - Entity extraction helpers
 * - Intent detection
 * - Hindi number parsing
 * - Structured JSON LLM responses
 * - TTS-safe cleaning
 */

const Groq = require('groq-sdk');
const workerSchemes = require('../data/worker_schemes.json');

const MODEL = 'llama-3.3-70b-versatile';
const MAX_RESPONSE_CHARS = 500;

let groqClient = null;

function getClient() {
    if (!process.env.GROQ_API_KEY) return null;
    if (!groqClient) {
        groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
    }
    return groqClient;
}

/* ============================================================
   ================= ENTITY EXTRACTION ========================
============================================================ */

async function extractField(speech, instruction, maxTokens = 30) {
    const client = getClient();
    if (!client) return null;

    try {
        const completion = await client.chat.completions.create({
            model: MODEL,
            messages: [
                { role: 'system', content: instruction },
                { role: 'user', content: speech }
            ],
            max_tokens: maxTokens,
            temperature: 0.0
        });

        const content = completion.choices?.[0]?.message?.content?.trim();
        if (!content || content === 'NONE') return null;
        return content;
    } catch (err) {
        console.error('[WorkerGroq] extractField error:', err.message);
        return null;
    }
}

async function extractName(speech) {
    return extractField(
        speech,
        `Extract ONLY the full person's name from this Hindi/English speech. Return just the name. If none found, return NONE.`
    );
}

async function extractCity(speech) {
    return extractField(
        speech,
        `Extract ONLY the city or location name from this Hindi/English speech. Return just the city. If none found, return NONE.`
    );
}

async function extractWorkType(speech) {
    return extractField(
        speech,
        `Extract the occupation. Map to one of:
        construction, domestic, vendor, driver, painter,
        plumber, electrician, mason, carpenter, tailor,
        rickshaw, agriculture, fishing, cleaning,
        security, loading, other.
        Return only the single category word.`
    );
}

async function extractNumber(speech, context = 'number') {
    const direct = tryDirectNumber(speech);
    if (direct !== null) return direct;

    const result = await extractField(
        speech,
        `Extract ONLY the numeric ${context} value from Hindi/English speech.
        Hindi examples: ek=1, do=2, paanch=5, chhe sau=600, hazaar=1000.
        Return only the number. If none found return 0.`
    );

    if (!result) return null;
    const parsed = parseInt(result, 10);
    return isNaN(parsed) ? null : parsed;
}

function tryDirectNumber(speech) {
    if (!speech) return null;
    const text = speech.toLowerCase();

    const map = {
        ek: 1, do: 2, teen: 3, char: 4, paanch: 5,
        chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
        bees: 20, pachees: 25, tees: 30,
        pachaas: 50, sau: 100,
        'paanch sau': 500,
        'chhe sau': 600,
        hazaar: 1000
    };

    for (const key of Object.keys(map).sort((a, b) => b.length - a.length)) {
        if (text.includes(key)) return map[key];
    }

    const match = text.match(/\b(\d+)\b/);
    if (match) return parseInt(match[1], 10);

    return null;
}

/* ============================================================
   ================= INTENT DETECTION =========================
============================================================ */

function isWageDispute(text = '') {
    const keywords = ['paisa nahi', 'nahi mila', 'unpaid', 'due', 'baaki'];
    return keywords.some(k => text.toLowerCase().includes(k));
}

function isMonthlySummary(text = '') {
    const keywords = ['mahina', 'summary', 'total', 'kamai'];
    return keywords.some(k => text.toLowerCase().includes(k));
}

function isEntitlementCheck(text = '') {
    const keywords = ['yojana', 'scheme', 'benefit', 'eligible'];
    return keywords.some(k => text.toLowerCase().includes(k));
}

/* ============================================================
   ================= FLOW PROMPTS =============================
============================================================ */

function buildSimpleJSONPrompt(basePrompt) {
    return `
${basePrompt}

CRITICAL:
Respond ONLY in valid JSON:
{"spoken": "your response", "extracted": {}}
`;
}

/* ============================================================
   ================= MAIN FLOW ENGINE =========================
============================================================ */

async function getWorkerAIResponse(
    flow,
    step,
    userMessage,
    workerProfile = {},
    collected = {},
    transcript = [],
    language = 'hi-IN',
    extraData = {}
) {
    const client = getClient();
    if (!client) return null;

    let systemPrompt = '';

    switch (flow) {
        case 'onboarding':
            systemPrompt = buildSimpleJSONPrompt(
                `You are a voice-based worker registration assistant.
Ask ONE question at a time in Hindi (Roman script).
Current step: ${step}.
Collected: ${JSON.stringify(collected)}`
            );
            break;

        case 'daily_log':
            systemPrompt = buildSimpleJSONPrompt(
                `You are a daily wage logging assistant.
Worker: ${workerProfile.name || ''}
Ask step ${step} question briefly.`
            );
            break;

        case 'dispute':
            systemPrompt = buildSimpleJSONPrompt(
                `You are a wage dispute assistant.
Be empathetic. Ask step ${step} question.`
            );
            break;

        case 'summary':
            systemPrompt = buildSimpleJSONPrompt(
                `Generate monthly summary in Hindi Roman.
Data: ${JSON.stringify(extraData)}`
            );
            break;

        case 'entitlement':
            systemPrompt = buildSimpleJSONPrompt(
                `Tell worker eligible schemes.
Profile: ${JSON.stringify(workerProfile)}
Schemes: ${JSON.stringify(workerSchemes)}`
            );
            break;

        default:
            return null;
    }

    const messages = [{ role: 'system', content: systemPrompt }];

    transcript.slice(-4).forEach(t => {
        messages.push({
            role: t.role === 'user' ? 'user' : 'assistant',
            content: t.text
        });
    });

    if (userMessage) {
        messages.push({ role: 'user', content: userMessage });
    }

    try {
        const completion = await client.chat.completions.create({
            model: MODEL,
            messages,
            max_tokens: 400,
            temperature: 0.1,
            response_format: { type: 'json_object' }
        });

        const raw = completion.choices?.[0]?.message?.content;
        if (!raw) return null;

        try {
            const parsed = JSON.parse(raw);
            return {
                spoken: cleanForTTS(parsed.spoken),
                extracted: parsed.extracted || {},
                raw
            };
        } catch {
            return {
                spoken: cleanForTTS(raw),
                extracted: {},
                raw
            };
        }
    } catch (err) {
        console.error('[WorkerGroq] Error:', err.message);
        return null;
    }
}

/* ============================================================
   ================= TTS CLEANER ==============================
============================================================ */

function cleanForTTS(text) {
    if (!text) return '';
    return text
        .replace(/[#*•\-]/g, ' ')
        .replace(/\n+/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/[{}[\]"]/g, '')
        .trim()
        .slice(0, MAX_RESPONSE_CHARS);
}

/* ============================================================
   ================= FLOW HELPERS =============================
============================================================ */

const FLOW_STEPS = {
    onboarding: ['name', 'city', 'workType', 'age', 'aadhaarLast4'],
    daily_log: ['hours', 'dailyRate', 'workDescription'],
    dispute: ['unpaidDays', 'employerName', 'employerPhone', 'siteLocation', 'totalDue']
};

function getFlowTotalSteps(flow) {
    return FLOW_STEPS[flow]?.length || 0;
}

function getFlowFieldAtStep(flow, step) {
    return FLOW_STEPS[flow]?.[step] || null;
}

/* ============================================================
   ================= EXPORTS =================================
============================================================ */

module.exports = {
    // Flow Engine
    getWorkerAIResponse,
    FLOW_STEPS,
    getFlowTotalSteps,
    getFlowFieldAtStep,
    cleanForTTS,

    // Entity Extraction
    extractName,
    extractCity,
    extractWorkType,
    extractNumber,
    tryDirectNumber,

    // Intent Detection
    isWageDispute,
    isMonthlySummary,
    isEntitlementCheck
};