/**
 * Labour Rights & Insurance Service
 * - Comprehensive knowledge base of Indian labour laws
 * - Government insurance scheme guidance (PMSBY, PMJJBY, e-Shram, Ayushman)
 * - Gemini 2.5 Flash for conversational Q&A on worker rights
 * - WhatsApp resource delivery (helplines, enrollment links, scheme details)
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');
const labourData = require('../data/labour_rights_insurance.json');

const MODEL = 'gemini-2.5-flash';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

let geminiClient = null;

function getClient() {
    if (!geminiClient) {
        geminiClient = new GoogleGenerativeAI(GEMINI_API_KEY);
    }
    return geminiClient;
}

// ── Sub-topic detection ──────────────────────────────────────────────

const RIGHTS_TOPICS = {
    minimum_wages: ['minimum wage', 'nyuntam vetan', 'kam paisa', 'wages', 'salary', 'vetan', 'kitna milna chahiye', 'rate', 'daily wage rate'],
    payment_delay: ['payment', 'paisa nahi mila', 'wages nahi mili', 'salary nahi', 'late payment', 'delay', 'deri'],
    workplace_injury: ['injury', 'chot', 'accident', 'hadsa', 'hurt', 'hospital', 'compensation', 'muavza', 'maut', 'death'],
    termination: ['nikala', 'terminate', 'fired', 'removal', 'nikal diya', 'job se', 'retrenchment', 'hata diya'],
    overtime: ['overtime', 'extra hours', 'zyada ghante', 'double pay', 'zyada kaam'],
    child_labour: ['bachcha', 'child', 'minor', 'chota', '14 saal', 'child labour', 'bal shram', 'bal mazdoor'],
    women_rights: ['mahila', 'woman', 'aurat', 'maternity', 'pregnancy', 'sexual harassment', 'chhuti'],
    construction: ['construction', 'building', 'nirman', 'site', 'thekedaar', 'contractor', 'helmet', 'safety'],
    migrant: ['migrant', 'doosra state', 'pravasi', 'bahar se aaya', 'migration'],
    contract: ['contract', 'theka', 'thekedaar', 'contractor', 'principal employer'],
    general_rights: ['rights', 'haq', 'adhikar', 'kanoon', 'law', 'labour law', 'kya haq hai']
};

const INSURANCE_TOPICS = {
    pmsby: ['pmsby', 'suraksha bima', 'accident insurance', 'durghatna', '20 rupees', '20 rupaye', 'bees rupaye'],
    pmjjby: ['pmjjby', 'jeevan jyoti', 'life insurance', 'jeevan bima', '436'],
    eshram: ['eshram', 'e-shram', 'shram card', 'free insurance', 'muft bima'],
    ayushman: ['ayushman', 'pmjay', 'jan arogya', 'health insurance', 'hospital', 'ilaj', 'health card', '5 lakh'],
    esic: ['esic', 'esi', 'rajya bima', 'state insurance', 'factory insurance'],
    bocw: ['bocw', 'building worker', 'construction welfare', 'nirman shramik', 'welfare board', 'mahabocw'],
    how_to_insure: ['insurance kaise', 'bima kaise', 'insured kaise', 'cover', 'policy leni hai', 'bima karwana', 'kaise loon', 'insurance lena'],
    compare: ['compare', 'kaunsa best', 'konsa accha', 'sabse sasta', 'cheapest', 'which insurance', 'private insurance', 'acko', 'digit', 'policybazaar']
};

/**
 * Detect if speech is about rights or insurance
 * @param {string} speechText
 * @returns {'rights'|'insurance'|'both'|null}
 */
function detectRightsOrInsurance(speechText) {
    if (!speechText) return null;
    const text = speechText.toLowerCase();

    const rightsTriggers = ['rights', 'haq', 'adhikar', 'kanoon', 'law', 'wages', 'payment', 'salary', 'vetan', 'injury', 'chot', 'termination', 'nikala', 'overtime', 'child labour', 'safety', 'minimum wage'];
    const insuranceTriggers = ['insurance', 'bima', 'insured', 'cover', 'policy', 'pmsby', 'pmjjby', 'eshram', 'ayushman', 'esic', 'suraksha', 'jeevan jyoti', 'health card'];

    const hasRights = rightsTriggers.some(kw => text.includes(kw));
    const hasInsurance = insuranceTriggers.some(kw => text.includes(kw));

    if (hasRights && hasInsurance) return 'both';
    if (hasRights) return 'rights';
    if (hasInsurance) return 'insurance';
    return null;
}

/**
 * Detect specific rights topic from speech
 */
function detectRightsTopic(speechText) {
    if (!speechText) return 'general_rights';
    const text = speechText.toLowerCase();

    for (const [topic, keywords] of Object.entries(RIGHTS_TOPICS)) {
        if (keywords.some(kw => text.includes(kw))) return topic;
    }
    return 'general_rights';
}

/**
 * Detect specific insurance topic from speech
 */
function detectInsuranceTopic(speechText) {
    if (!speechText) return 'how_to_insure';
    const text = speechText.toLowerCase();

    for (const [topic, keywords] of Object.entries(INSURANCE_TOPICS)) {
        if (keywords.some(kw => text.includes(kw))) return topic;
    }
    return 'how_to_insure';
}

// ── Response builders ────────────────────────────────────────────────

/**
 * Get rights response for a specific topic — uses knowledge base
 */
function getRightsResponse(topic, language = 'hi-IN') {
    const acts = labourData.labour_acts;
    const queries = labourData.common_queries;

    const responses = {
        minimum_wages: {
            'hi-IN': () => {
                const act = acts.minimum_wages_act;
                return `${act.hindiName} ke anusaar: ${act.key_rights.join('. ')}. Maharashtra mein unskilled worker ka minimum wage ${act.current_rates.maharashtra_unskilled} hai. Agar minimum wage nahi mil raha to helpline call karein: ${act.complaint_helpline}.`;
            },
            'en-IN': () => {
                const act = acts.minimum_wages_act;
                return `Under the ${act.name}: ${act.key_rights.join('. ')}. Maharashtra unskilled minimum wage is ${act.current_rates.maharashtra_unskilled}. If not getting minimum wage, call helpline: ${act.complaint_helpline}.`;
            }
        },
        payment_delay: {
            'hi-IN': () => queries.wages_not_paid.hindi,
            'en-IN': () => queries.wages_not_paid.english
        },
        workplace_injury: {
            'hi-IN': () => queries.workplace_injury.hindi,
            'en-IN': () => queries.workplace_injury.english
        },
        termination: {
            'hi-IN': () => queries.termination_rights.hindi,
            'en-IN': () => queries.termination_rights.english
        },
        overtime: {
            'hi-IN': () => `Overtime ke niyam: Ek din mein 9 ghante se zyada kaam karna overtime hai. Overtime ka rate normal wage ka double hota hai. Ek hafte mein 48 ghante se zyada kaam nahi karwa sakte. Agar employer overtime nahi de raha to Labour Inspector ko complaint karein: 1800-11-0039.`,
            'en-IN': () => `Overtime rules: Working more than 9 hours per day is overtime. Overtime rate must be double the normal wage. Maximum 48 hours per week. If employer doesn't pay overtime, complain to Labour Inspector: 1800-11-0039.`
        },
        child_labour: {
            'hi-IN': () => {
                const act = acts.child_labour_act;
                return `${act.hindiName}: ${act.key_rights.join('. ')}. Agar kahi child labour dikh raha hai to turant Childline call karein: ${act.helpline}.`;
            },
            'en-IN': () => {
                const act = acts.child_labour_act;
                return `${act.name}: ${act.key_rights.join('. ')}. Report child labour immediately to Childline: ${act.helpline}.`;
            }
        },
        women_rights: {
            'hi-IN': () => `Mahila shramikon ke adhikar: Samaan kaam ke liye samaan vetan milna chahiye. Maternity leave 26 weeks ki milti hai full salary ke saath. Workplace pe sexual harassment ke khilaf Internal Complaints Committee honi chahiye. Mahila Helpline: 181.`,
            'en-IN': () => `Women workers' rights: Equal pay for equal work. 26 weeks maternity leave with full salary. Workplace must have Internal Complaints Committee for sexual harassment. Women Helpline: 181.`
        },
        construction: {
            'hi-IN': () => {
                const act = acts.building_construction_workers_act;
                return `${act.hindiName}: ${act.key_rights.join('. ')}. Maharashtra mein registration karein: ${act.maharashtra_welfare_board}. Helpline: 1800-889-2816.`;
            },
            'en-IN': () => {
                const act = acts.building_construction_workers_act;
                return `${act.name}: ${act.key_rights.join('. ')}. Register in Maharashtra at: ${act.maharashtra_welfare_board}. Helpline: 1800-889-2816.`;
            }
        },
        migrant: {
            'hi-IN': () => {
                const act = acts.interstate_migrant_workers_act;
                return `${act.hindiName}: ${act.key_rights.join('. ')}. Complaint ke liye Labour Helpline: 1800-11-0039.`;
            },
            'en-IN': () => {
                const act = acts.interstate_migrant_workers_act;
                return `${act.name}: ${act.key_rights.join('. ')}. For complaints call Labour Helpline: 1800-11-0039.`;
            }
        },
        contract: {
            'hi-IN': () => {
                const act = acts.contract_labour_act;
                return `${act.hindiName}: ${act.key_rights.join('. ')}. Contractor wages nahi de raha to principal employer se maango. Helpline: 1800-11-0039.`;
            },
            'en-IN': () => {
                const act = acts.contract_labour_act;
                return `${act.name}: ${act.key_rights.join('. ')}. If contractor doesn't pay, claim from principal employer. Helpline: 1800-11-0039.`;
            }
        },
        general_rights: {
            'hi-IN': () => `Aapke sabse zaroori adhikar: 1. Minimum wage milni chahiye — Maharashtra mein ₹536 per din. 2. Wages time pe milni chahiye — 7 tarikh tak. 3. Kaam mein chot lagi to employer ka kharcha. 4. e-Shram card se free ₹2 lakh insurance. 5. Overtime ka double paisa milna chahiye. Kisi bhi complaint ke liye Labour Helpline: 1800-11-0039.`,
            'en-IN': () => `Your key rights: 1. Minimum wage must be paid — ₹536/day in Maharashtra. 2. Wages must be paid by 7th of month. 3. Workplace injury — employer must pay. 4. e-Shram card gives free ₹2 lakh insurance. 5. Overtime must be paid at double rate. For any complaint: Labour Helpline 1800-11-0039.`
        }
    };

    const handler = responses[topic]?.[language] || responses[topic]?.['hi-IN'] || responses.general_rights[language];
    return handler ? handler() : responses.general_rights[language]();
}

/**
 * Get insurance response for a specific topic
 */
function getInsuranceResponse(topic, language = 'hi-IN') {
    const schemes = labourData.insurance_schemes;
    const queries = labourData.common_queries;

    const responses = {
        pmsby: {
            'hi-IN': () => {
                const s = schemes.pmsby;
                return `${s.hindiName}: ${s.key_points.join('. ')}. Helpline: ${s.helpline}. Website: ${s.website}.`;
            },
            'en-IN': () => {
                const s = schemes.pmsby;
                return `${s.name}: ${s.key_points.join('. ')}. Helpline: ${s.helpline}. Website: ${s.website}.`;
            }
        },
        pmjjby: {
            'hi-IN': () => {
                const s = schemes.pmjjby;
                return `${s.hindiName}: ${s.key_points.join('. ')}. Helpline: ${s.helpline}. Website: ${s.website}.`;
            },
            'en-IN': () => {
                const s = schemes.pmjjby;
                return `${s.name}: ${s.key_points.join('. ')}. Helpline: ${s.helpline}. Website: ${s.website}.`;
            }
        },
        eshram: {
            'hi-IN': () => {
                const s = schemes.eshram_insurance;
                return `${s.hindiName}: ${s.key_points.join('. ')}. Helpline: ${s.helpline}. Register karein: ${s.website}.`;
            },
            'en-IN': () => {
                const s = schemes.eshram_insurance;
                return `${s.name}: ${s.key_points.join('. ')}. Helpline: ${s.helpline}. Register at: ${s.website}.`;
            }
        },
        ayushman: {
            'hi-IN': () => {
                const s = schemes.ayushman_bharat;
                return `${s.hindiName}: ${s.key_points.join('. ')}. Helpline: ${s.helpline}. Website: ${s.website}.`;
            },
            'en-IN': () => {
                const s = schemes.ayushman_bharat;
                return `${s.name}: ${s.key_points.join('. ')}. Helpline: ${s.helpline}. Website: ${s.website}.`;
            }
        },
        esic: {
            'hi-IN': () => {
                const s = schemes.esic;
                return `${s.hindiName}: ${s.key_points.join('. ')}. Helpline: ${s.helpline}. Website: ${s.website}.`;
            },
            'en-IN': () => {
                const s = schemes.esic;
                return `${s.name}: ${s.key_points.join('. ')}. Helpline: ${s.helpline}. Website: ${s.website}.`;
            }
        },
        bocw: {
            'hi-IN': () => {
                const s = schemes.bocw_welfare;
                return `${s.hindiName}: ${s.key_points.join('. ')}. Maharashtra portal: ${s.maharashtra_portal}.`;
            },
            'en-IN': () => {
                const s = schemes.bocw_welfare;
                return `${s.name}: ${s.key_points.join('. ')}. Maharashtra portal: ${s.maharashtra_portal}.`;
            }
        },
        how_to_insure: {
            'hi-IN': () => queries.how_to_get_insured.hindi,
            'en-IN': () => queries.how_to_get_insured.english
        },
        compare: {
            'hi-IN': () => {
                const pvt = labourData.private_insurance_links;
                return `Government schemes sabse saste aur best hain: e-Shram FREE ₹2 lakh, PMSBY ₹20 mein ₹2 lakh, PMJJBY ₹436 mein ₹2 lakh. Private insurance ke liye PolicyBazaar pe compare karein: ${pvt.policybazaar.url}. ACKO aur Digit bhi budget-friendly hain.`;
            },
            'en-IN': () => {
                const pvt = labourData.private_insurance_links;
                return `Government schemes are cheapest: e-Shram FREE ₹2 lakh, PMSBY ₹20 for ₹2 lakh, PMJJBY ₹436 for ₹2 lakh. For private insurance compare on PolicyBazaar: ${pvt.policybazaar.url}. ACKO and Digit are also budget-friendly options.`;
            }
        }
    };

    const handler = responses[topic]?.[language] || responses[topic]?.['hi-IN'] || responses.how_to_insure[language];
    return handler ? handler() : responses.how_to_insure[language]();
}

// ── Gemini AI for custom questions ───────────────────────────────────

/**
 * Use Gemini to answer custom labour rights / insurance questions
 * Falls back to knowledge base if Gemini fails
 */
async function getAIRightsAnswer(userQuestion, language = 'hi-IN') {
    const client = getClient();

    try {
        const langNote = language === 'hi-IN'
            ? 'Respond in simple conversational Hindi (Hinglish is fine). Keep it under 200 words.'
            : 'Respond in simple English. Keep it under 200 words.';

        // Build context from knowledge base
        const actsContext = Object.values(labourData.labour_acts)
            .map(a => `${a.name}: ${a.key_rights.join('; ')}`)
            .join('\n');
        const schemesContext = Object.values(labourData.insurance_schemes)
            .map(s => `${s.name}: Premium ${s.premium}. ${s.key_points.join('; ')}`)
            .join('\n');

        const prompt = `You are an expert Indian labour rights advisor on a phone helpline.
${langNote}

Knowledge Base - Labour Acts:
${actsContext}

Knowledge Base - Insurance Schemes:
${schemesContext}

Emergency Helplines: Labour 1800-11-0039, e-Shram 14434, Ayushman 14555, ESIC 1800-11-2526, Women 181, Childline 1098.

Answer the worker's question accurately based on this knowledge. If the question is about something not covered, say you'll send more info on WhatsApp and recommend calling the Labour Helpline 1800-11-0039.
Do NOT use markdown, bullets, or special symbols — plain conversational speech only.
Always end with a relevant helpline number.`;

        const model = client.getGenerativeModel({ model: MODEL });
        const result = await model.generateContent(prompt + '\n\nWorker ka sawaal: ' + userQuestion);

        const aiResponse = result.response.text().trim();
        if (aiResponse && aiResponse.length > 30) {
            return aiResponse;
        }
    } catch (err) {
        console.error('[LabourRights] Gemini AI failed:', err.message);
    }

    // Fallback
    return null;
}

// ── WhatsApp message builders ────────────────────────────────────────

/**
 * Build WhatsApp message for labour rights resources
 */
function buildRightsWhatsAppMessage(topic = 'general') {
    const helplines = labourData.emergency_helplines;

    let msg = `🙏 *Nagrik Suvidha — Mazdoor Adhikar (Labour Rights)*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;

    msg += `⚖️ *Aapke Zaroori Adhikar:*\n`;
    msg += `• Minimum wage: Maharashtra mein ₹536/din\n`;
    msg += `• Wages 7 tarikh tak milni chahiye\n`;
    msg += `• Overtime ka double paisa\n`;
    msg += `• Kaam mein chot = employer ka kharcha\n`;
    msg += `• Mahila: 26 weeks maternity leave + equal pay\n\n`;

    msg += `📞 *Emergency Helplines:*\n`;
    for (const [key, info] of Object.entries(helplines)) {
        msg += `• ${info.name}: ${info.number}\n`;
    }

    msg += `\n🔗 *Complaint Portals:*\n`;
    msg += `• Shram Suvidha: https://shramsuvidha.gov.in\n`;
    msg += `• BOCW Maharashtra: https://mahabocw.in\n`;
    msg += `• e-Shram Registration: https://eshram.gov.in\n\n`;

    msg += `📖 *Labour Laws Guide:*\n`;
    msg += `• Minimum Wages Act 1948\n`;
    msg += `• Payment of Wages Act 1936\n`;
    msg += `• Workmen's Compensation Act 1923\n`;
    msg += `• Building Workers Welfare Act 1996\n`;
    msg += `• Social Security Code 2020\n\n`;

    msg += `_Aapke haq hain — jaanein, maangein, paayein! 💪_`;

    return msg;
}

/**
 * Build WhatsApp message for insurance enrollment guide
 */
function buildInsuranceWhatsAppMessage() {
    const schemes = labourData.insurance_schemes;
    const pvt = labourData.private_insurance_links;

    let msg = `🙏 *Nagrik Suvidha — Mazdoor Bima Guide (Insurance)*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;

    msg += `🆓 *FREE Government Insurance:*\n\n`;

    msg += `1️⃣ *e-Shram Card* (FREE)\n`;
    msg += `   Coverage: ₹2 lakh accident insurance\n`;
    msg += `   Register: ${schemes.eshram_insurance.website}\n`;
    msg += `   Helpline: ${schemes.eshram_insurance.helpline}\n\n`;

    msg += `2️⃣ *PMSBY* (₹20/saal)\n`;
    msg += `   Coverage: ₹2 lakh accident death/disability\n`;
    msg += `   Enroll: Any bank branch\n`;
    msg += `   Website: ${schemes.pmsby.website}\n\n`;

    msg += `3️⃣ *PMJJBY* (₹436/saal)\n`;
    msg += `   Coverage: ₹2 lakh life cover (any cause death)\n`;
    msg += `   Enroll: Any bank branch\n`;
    msg += `   Website: ${schemes.pmjjby.website}\n\n`;

    msg += `4️⃣ *Ayushman Bharat* (FREE)\n`;
    msg += `   Coverage: ₹5 lakh health per family per year\n`;
    msg += `   Check eligibility: https://mera.pmjay.gov.in\n`;
    msg += `   Helpline: ${schemes.ayushman_bharat.helpline}\n\n`;

    msg += `5️⃣ *BOCW Welfare* (₹25-100 one time)\n`;
    msg += `   Coverage: Death, disability, pension, education\n`;
    msg += `   Maharashtra: ${schemes.bocw_welfare.maharashtra_portal}\n\n`;

    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `💡 *Quick Action Plan:*\n`;
    msg += `Step 1: e-Shram card banao (FREE ₹2L cover)\n`;
    msg += `Step 2: Bank jao PMSBY form bharo (₹20)\n`;
    msg += `Step 3: PMJJBY bhi bharo (₹436)\n`;
    msg += `= Total ₹456 mein ₹6 lakh ka coverage! 🎉\n\n`;

    msg += `🏥 *Private Insurance (Optional):*\n`;
    msg += `• ${pvt.acko.name}: ${pvt.acko.health_url}\n`;
    msg += `• ${pvt.digit.name}: ${pvt.digit.health_url}\n`;
    msg += `• ${pvt.policybazaar.name}: ${pvt.policybazaar.url}\n\n`;

    msg += `📞 *Jan Suraksha Helpline:* 1800-180-1111\n\n`;
    msg += `_Sirf ₹456 mein ₹6 lakh suraksha — aaj hi karwayein! 🛡️_`;

    return msg;
}

/**
 * Build full combined WhatsApp message
 */
function buildFullRightsInsuranceWhatsApp() {
    return buildRightsWhatsAppMessage() + '\n\n' + '─'.repeat(30) + '\n\n' + buildInsuranceWhatsAppMessage();
}

// ── IVR sub-menu text ────────────────────────────────────────────────

/**
 * Get the rights/insurance sub-menu text
 */
function getRightsInsuranceMenu(language = 'hi-IN') {
    if (language === 'hi-IN') {
        return 'Aap kya jaanna chahte hain? Ek boliye: Adhikar jaanne ke liye. Do boliye: Insurance ya Bima ke liye. Ya seedha apna sawaal boliye, main jawab dunga.';
    }
    return 'What would you like to know? Say one for Labour Rights. Say two for Insurance. Or directly ask your question.';
}

/**
 * Get supported rights topics list
 */
function getSupportedRightsTopics(language = 'hi-IN') {
    if (language === 'hi-IN') {
        return 'Minimum wage, wages nahi mili, kaam mein chot, naukri se nikala, overtime, child labour, mahila adhikar, construction worker, ya koi bhi sawaal.';
    }
    return 'Minimum wages, unpaid wages, workplace injury, termination, overtime, child labour, women rights, construction worker welfare, or any question.';
}

/**
 * Get supported insurance topics list
 */
function getSupportedInsuranceTopics(language = 'hi-IN') {
    if (language === 'hi-IN') {
        return 'e-Shram card, PMSBY 20 rupaye wala, PMJJBY jeevan bima, Ayushman Bharat health card, ESIC, Construction worker welfare, ya insurance kaise loon.';
    }
    return 'e-Shram card, PMSBY accident cover, PMJJBY life insurance, Ayushman Bharat health card, ESIC, Construction worker welfare, or how to get insured.';
}

module.exports = {
    detectRightsOrInsurance,
    detectRightsTopic,
    detectInsuranceTopic,
    getRightsResponse,
    getInsuranceResponse,
    getAIRightsAnswer,
    buildRightsWhatsAppMessage,
    buildInsuranceWhatsAppMessage,
    buildFullRightsInsuranceWhatsApp,
    getRightsInsuranceMenu,
    getSupportedRightsTopics,
    getSupportedInsuranceTopics
};
