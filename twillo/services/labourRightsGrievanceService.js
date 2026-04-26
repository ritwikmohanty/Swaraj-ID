/**
 * Labour Rights & Grievance Service
 * - Comprehensive knowledge base of Indian labour laws
 * - Grievance filing system → sent to Labour Union
 * - Gemini 2.5 Flash for conversational Q&A on worker rights
 * - WhatsApp acknowledgement & resource delivery
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');
const labourData = require('../data/labour_rights_grievance.json');
const Grievance = require('../models/Grievance');

const MODEL = 'gemini-2.5-flash';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

let geminiClient = null;

function getClient() {
    if (!geminiClient) {
        geminiClient = new GoogleGenerativeAI(GEMINI_API_KEY);
    }
    return geminiClient;
}

// ── Rights topic detection ───────────────────────────────────────────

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

// ── Grievance category detection ─────────────────────────────────────

const GRIEVANCE_CATEGORIES = {
    overtime_not_paid: ['overtime nahi', 'overtime ka paisa', 'extra ghante', 'zyada kaam kiya', 'double pay nahi', 'overtime ka paisa nahi'],
    wages_not_paid: ['paisa nahi', 'wages nahi', 'salary nahi', 'payment nahi', 'paisa dena', 'paisa nahi diya', 'tankhwah', 'vetan nahi', 'pagar nahi', 'dihadi nahi'],
    workplace_injury: ['chot', 'injury', 'accident', 'hadsa', 'hospital', 'gir gaya', 'haath kata', 'pair toota'],
    unsafe_conditions: ['safety nahi', 'helmet nahi', 'khatarnak jagah', 'unsafe', 'danger', 'no safety', 'suraksha nahi', 'equipment nahi', 'khatarnak'],
    wrongful_termination: ['nikala', 'nikal diya', 'hata diya', 'terminate', 'fired', 'naukari se', 'job se nikala', 'bina notice'],
    discrimination: ['discrimination', 'bhedbhav', 'harassment', 'utpeedan', 'jaati', 'caste', 'gender', 'aurat hone ke karan'],
    child_labour: ['bachcha', 'child labour', 'bal shram', 'chota bachcha kaam', 'minor'],
    contractor_exploitation: ['thekedaar', 'contractor', 'theka', 'commission kaat', 'agency', 'dalaali'],
    no_id_card: ['card nahi', 'registration nahi', 'eshram nahi', 'id nahi', 'pehchaan patra'],
    other: ['shikayat', 'complaint', 'grievance', 'problem', 'samasya', 'pareshani']
};

/**
 * Detect if user wants rights info or wants to file a grievance
 * @param {string} speechText
 * @returns {'rights'|'grievance'|null}
 */
function detectRightsOrGrievance(speechText) {
    if (!speechText) return null;
    const text = speechText.toLowerCase();

    const rightsTriggers = ['rights', 'haq', 'adhikar', 'kanoon', 'law', 'kya haq', 'jaankari', 'information', 'batao', 'bataiye', 'samjhao', 'explain', 'kya hai'];
    const grievanceTriggers = ['shikayat', 'complaint', 'grievance', 'report', 'darj', 'file', 'likhwana', 'pareshani', 'problem', 'dikkat', 'nahi mila', 'nahi diya', 'nikala', 'chot', 'maara', 'daanta'];

    const hasRights = rightsTriggers.some(kw => text.includes(kw));
    const hasGrievance = grievanceTriggers.some(kw => text.includes(kw));

    if (hasGrievance) return 'grievance';
    if (hasRights) return 'rights';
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
 * Detect grievance category from speech
 */
function detectGrievanceCategory(speechText) {
    if (!speechText) return 'other';
    const text = speechText.toLowerCase();

    for (const [category, keywords] of Object.entries(GRIEVANCE_CATEGORIES)) {
        if (keywords.some(kw => text.includes(kw))) return category;
    }
    return 'other';
}

// ── Rights response builder (knowledge base) ────────────────────────

function getRightsResponse(topic, language = 'hi-IN') {
    const acts = labourData.labour_acts;
    const queries = labourData.common_queries;

    const responses = {
        minimum_wages: {
            'hi-IN': () => {
                const act = acts.minimum_wages_act;
                return `${act.hindiName} ke anusaar: ${act.key_rights.join('. ')}. Maharashtra mein unskilled worker ka minimum wage ${act.current_rates.maharashtra_unskilled} hai. Agar minimum wage nahi mil raha to helpline call karein: ${act.complaint_helpline}. Ya aap shikayat darj karna chahein to main abhi aapki madad kar sakta hoon.`;
            },
            'en-IN': () => {
                const act = acts.minimum_wages_act;
                return `Under the ${act.name}: ${act.key_rights.join('. ')}. Maharashtra unskilled minimum wage is ${act.current_rates.maharashtra_unskilled}. If not getting minimum wage, call helpline: ${act.complaint_helpline}. Or I can help you file a grievance right now.`;
            }
        },
        payment_delay: {
            'hi-IN': () => queries.wages_not_paid.hindi + ' Agar aap shikayat darj karna chahte hain to Do dabayein.',
            'en-IN': () => queries.wages_not_paid.english + ' If you want to file a grievance, press 2.'
        },
        workplace_injury: {
            'hi-IN': () => queries.workplace_injury.hindi + ' Agar aap shikayat darj karna chahte hain to Do dabayein.',
            'en-IN': () => queries.workplace_injury.english + ' If you want to file a grievance, press 2.'
        },
        termination: {
            'hi-IN': () => queries.termination_rights.hindi + ' Agar aap shikayat darj karna chahte hain to Do dabayein.',
            'en-IN': () => queries.termination_rights.english + ' If you want to file a grievance, press 2.'
        },
        overtime: {
            'hi-IN': () => `Overtime ke niyam: Ek din mein 9 ghante se zyada kaam karna overtime hai. Overtime ka rate normal wage ka double hota hai. Ek hafte mein 48 ghante se zyada kaam nahi karwa sakte. Agar employer overtime nahi de raha to Labour Inspector ko complaint karein: 1800-11-0039. Ya shikayat darj karne ke liye Do dabayein.`,
            'en-IN': () => `Overtime rules: Working more than 9 hours per day is overtime. Overtime rate must be double the normal wage. Maximum 48 hours per week. If employer doesn't pay overtime, complain to Labour Inspector: 1800-11-0039. Or press 2 to file a grievance.`
        },
        child_labour: {
            'hi-IN': () => {
                const act = acts.child_labour_act;
                return `${act.hindiName}: ${act.key_rights.join('. ')}. Agar kahi child labour dikh raha hai to turant Childline call karein: ${act.helpline}. Ya shikayat darj karne ke liye Do dabayein.`;
            },
            'en-IN': () => {
                const act = acts.child_labour_act;
                return `${act.name}: ${act.key_rights.join('. ')}. Report child labour immediately to Childline: ${act.helpline}. Or press 2 to file a grievance.`;
            }
        },
        women_rights: {
            'hi-IN': () => `Mahila shramikon ke adhikar: Samaan kaam ke liye samaan vetan milna chahiye. Maternity leave 26 weeks ki milti hai full salary ke saath. Workplace pe sexual harassment ke khilaf Internal Complaints Committee honi chahiye. Mahila Helpline: 181. Shikayat darj karne ke liye Do dabayein.`,
            'en-IN': () => `Women workers' rights: Equal pay for equal work. 26 weeks maternity leave with full salary. Workplace must have Internal Complaints Committee for sexual harassment. Women Helpline: 181. Press 2 to file a grievance.`
        },
        construction: {
            'hi-IN': () => {
                const act = acts.building_construction_workers_act;
                return `${act.hindiName}: ${act.key_rights.join('. ')}. Maharashtra mein registration karein: ${act.maharashtra_welfare_board}. Helpline: 1800-889-2816. Shikayat darj karne ke liye Do dabayein.`;
            },
            'en-IN': () => {
                const act = acts.building_construction_workers_act;
                return `${act.name}: ${act.key_rights.join('. ')}. Register in Maharashtra at: ${act.maharashtra_welfare_board}. Helpline: 1800-889-2816. Press 2 to file a grievance.`;
            }
        },
        migrant: {
            'hi-IN': () => {
                const act = acts.interstate_migrant_workers_act;
                return `${act.hindiName}: ${act.key_rights.join('. ')}. Complaint ke liye Labour Helpline: 1800-11-0039. Shikayat darj karne ke liye Do dabayein.`;
            },
            'en-IN': () => {
                const act = acts.interstate_migrant_workers_act;
                return `${act.name}: ${act.key_rights.join('. ')}. For complaints call Labour Helpline: 1800-11-0039. Press 2 to file a grievance.`;
            }
        },
        contract: {
            'hi-IN': () => {
                const act = acts.contract_labour_act;
                return `${act.hindiName}: ${act.key_rights.join('. ')}. Contractor wages nahi de raha to principal employer se maango. Helpline: 1800-11-0039. Shikayat darj karne ke liye Do dabayein.`;
            },
            'en-IN': () => {
                const act = acts.contract_labour_act;
                return `${act.name}: ${act.key_rights.join('. ')}. If contractor doesn't pay, claim from principal employer. Helpline: 1800-11-0039. Press 2 to file a grievance.`;
            }
        },
        general_rights: {
            'hi-IN': () => `Aapke sabse zaroori adhikar: 1. Minimum wage milni chahiye — Maharashtra mein ₹536 per din. 2. Wages time pe milni chahiye — 7 tarikh tak. 3. Kaam mein chot lagi to employer ka kharcha. 4. Overtime ka double paisa milna chahiye. 5. Koi bhi discrimination allowed nahi hai. Kisi bhi complaint ke liye Labour Helpline: 1800-11-0039. Ya shikayat darj karne ke liye Do dabayein.`,
            'en-IN': () => `Your key rights: 1. Minimum wage must be paid — ₹536/day in Maharashtra. 2. Wages must be paid by 7th of month. 3. Workplace injury — employer must pay. 4. Overtime must be paid at double rate. 5. No discrimination allowed. For any complaint: Labour Helpline 1800-11-0039. Or press 2 to file a grievance.`
        }
    };

    const handler = responses[topic]?.[language] || responses[topic]?.['hi-IN'] || responses.general_rights[language];
    return handler ? handler() : responses.general_rights[language]();
}

// ── Gemini AI for custom rights questions ────────────────────────────

async function getAIRightsAnswer(userQuestion, language = 'hi-IN') {
    const client = getClient();

    try {
        const langNote = language === 'hi-IN'
            ? 'Respond in simple conversational Hindi (Hinglish is fine). Keep it under 200 words.'
            : 'Respond in simple English. Keep it under 200 words.';

        const actsContext = Object.values(labourData.labour_acts)
            .map(a => `${a.name}: ${a.key_rights.join('; ')}`)
            .join('\n');

        const prompt = `You are an expert Indian labour rights advisor on a phone helpline.
${langNote}

Knowledge Base - Labour Acts:
${actsContext}

Emergency Helplines: Labour 1800-11-0039, Women 181, Childline 1098, BOCW Maharashtra 1800-889-2816.

Answer the worker's question accurately based on this knowledge. If their issue sounds like a grievance, also mention that they can file a formal complaint through our system which will go to the labour union for resolution.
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
    return null;
}

// ── Grievance filing ─────────────────────────────────────────────────

/**
 * File a new grievance — saves to MongoDB, returns grievance object
 */
async function fileGrievance({ workerPhone, workerName, category, description, employerName, workLocation, callSid, language }) {
    const categoryInfo = labourData.grievance_categories[category] || labourData.grievance_categories.other;

    const grievance = new Grievance({
        workerPhone: workerPhone || 'unknown',
        workerName: workerName || 'Unknown Worker',
        category: category || 'other',
        categoryLabel: categoryInfo.hindiName || categoryInfo.name,
        description: description || 'No description provided',
        employerName: employerName || null,
        workLocation: workLocation || null,
        severity: categoryInfo.severity || 'medium',
        status: 'registered',
        callSid: callSid || null,
        language: language || 'hi-IN',
        escalatedTo: categoryInfo.escalation_to || null
    });

    try {
        await grievance.save();
        console.log(`[Grievance] Filed: ${grievance.grievanceId} | Category: ${category} | Severity: ${categoryInfo.severity}`);
        return grievance;
    } catch (err) {
        console.error('[Grievance] Failed to save:', err.message);
        // Return a mock grievance if DB fails
        return {
            grievanceId: `GRV-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
            workerPhone,
            workerName,
            category,
            categoryLabel: categoryInfo.hindiName,
            description,
            severity: categoryInfo.severity,
            status: 'registered',
            _mock: true
        };
    }
}

/**
 * Get all grievances (for union dashboard)
 */
async function getGrievances(filters = {}) {
    try {
        const query = {};
        if (filters.status) query.status = filters.status;
        if (filters.category) query.category = filters.category;
        if (filters.severity) query.severity = filters.severity;
        if (filters.workerPhone) query.workerPhone = filters.workerPhone;

        return await Grievance.find(query).sort({ createdAt: -1 }).limit(filters.limit || 50);
    } catch (err) {
        console.error('[Grievance] Failed to fetch:', err.message);
        return [];
    }
}

/**
 * Update grievance status (for union)
 */
async function updateGrievanceStatus(grievanceId, { status, resolution, assignedTo, unionNote }) {
    try {
        const update = {};
        if (status) update.status = status;
        if (resolution) update.resolution = resolution;
        if (assignedTo) update.assignedTo = assignedTo;
        if (status === 'resolved') update.resolvedAt = new Date();
        if (status === 'escalated') update.escalatedAt = new Date();

        const grievance = await Grievance.findOneAndUpdate(
            { grievanceId },
            {
                $set: update,
                ...(unionNote ? { $push: { unionNotes: { note: unionNote, addedBy: 'union_rep' } } } : {})
            },
            { new: true }
        );
        return grievance;
    } catch (err) {
        console.error('[Grievance] Failed to update:', err.message);
        return null;
    }
}

// ── WhatsApp message builders ────────────────────────────────────────

/**
 * Build WhatsApp acknowledgement for a filed grievance
 */
function buildGrievanceAcknowledgement(grievance, language = 'hi-IN') {
    const unionInfo = labourData.labour_union_info;

    if (language === 'hi-IN') {
        let msg = `🙏 *Nagrik Suvidha — Shikayat Darj Ho Gayi*\n`;
        msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;
        msg += `📋 *Shikayat ID:* ${grievance.grievanceId}\n`;
        msg += `📅 *Darj Hui:* ${new Date().toLocaleDateString('hi-IN')}\n`;
        msg += `📂 *Category:* ${grievance.categoryLabel || grievance.category}\n`;
        msg += `⚡ *Severity:* ${grievance.severity === 'critical' ? '🔴 Critical' : grievance.severity === 'high' ? '🟠 High' : '🟡 Medium'}\n`;
        msg += `📝 *Vivaran:* ${grievance.description}\n\n`;

        msg += `━━━━━━━━━━━━━━━━━━━━\n`;
        msg += `👥 *Labour Union ko bhej di gayi hai*\n\n`;
        msg += `✅ ${unionInfo.response_commitment}\n\n`;

        msg += `📞 *Aage ke steps:*\n`;
        unionInfo.escalation_process.forEach((step, i) => {
            msg += `${i + 1}. ${step.split(': ')[1] || step}\n`;
        });

        msg += `\n📞 *Labour Helpline:* ${unionInfo.contact_phone}\n`;
        msg += `📍 *Union Office:* ${unionInfo.office_address}\n`;
        msg += `⏰ *Working Hours:* ${unionInfo.working_hours}\n\n`;

        msg += `_Aapki shikayat hamari zimmedaari hai. Hum aapke saath hain! 💪_`;

        return msg;
    }

    let msg = `🙏 *Nagrik Suvidha — Grievance Registered*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    msg += `📋 *Grievance ID:* ${grievance.grievanceId}\n`;
    msg += `📅 *Filed On:* ${new Date().toLocaleDateString('en-IN')}\n`;
    msg += `📂 *Category:* ${grievance.categoryLabel || grievance.category}\n`;
    msg += `⚡ *Severity:* ${grievance.severity === 'critical' ? '🔴 Critical' : grievance.severity === 'high' ? '🟠 High' : '🟡 Medium'}\n`;
    msg += `📝 *Description:* ${grievance.description}\n\n`;

    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `👥 *Sent to Labour Union*\n\n`;
    msg += `✅ ${unionInfo.response_commitment}\n\n`;

    msg += `📞 *Next Steps:*\n`;
    unionInfo.escalation_process.forEach((step, i) => {
        msg += `${i + 1}. ${step.split(': ')[1] || step}\n`;
    });

    msg += `\n📞 *Labour Helpline:* ${unionInfo.contact_phone}\n`;
    msg += `📍 *Union Office:* ${unionInfo.office_address}\n`;
    msg += `⏰ *Working Hours:* ${unionInfo.working_hours}\n\n`;

    msg += `_Your grievance is our responsibility. We are with you! 💪_`;

    return msg;
}

/**
 * Build WhatsApp message for labour rights resources
 */
function buildRightsWhatsAppMessage() {
    const helplines = labourData.emergency_helplines;

    let msg = `🙏 *Nagrik Suvidha — Mazdoor Adhikar (Labour Rights)*\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;

    msg += `⚖️ *Aapke Zaroori Adhikar:*\n`;
    msg += `• Minimum wage: Maharashtra mein ₹536/din\n`;
    msg += `• Wages 7 tarikh tak milni chahiye\n`;
    msg += `• Overtime ka double paisa\n`;
    msg += `• Kaam mein chot = employer ka kharcha\n`;
    msg += `• Mahila: 26 weeks maternity leave + equal pay\n`;
    msg += `• Child labour (14 saal se kam) strictly banned\n\n`;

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

    msg += `🚨 *Shikayat darj karne ke liye:*\n`;
    msg += `Nagrik Suvidha Helpline call karein aur 8 dabayein!\n\n`;

    msg += `_Aapke haq hain — jaanein, maangein, paayein! 💪_`;

    return msg;
}

// ── IVR menu text ────────────────────────────────────────────────────

function getRightsGrievanceMenu(language = 'hi-IN') {
    if (language === 'hi-IN') {
        return 'Aap kya karna chahte hain? Ek dabayein: Apne adhikar jaanne ke liye. Do dabayein: Shikayat darj karne ke liye. Ya seedha apna sawaal boliye.';
    }
    return 'What would you like to do? Press 1 for Labour Rights information. Press 2 to file a Grievance. Or directly ask your question.';
}

function getSupportedGrievanceCategories(language = 'hi-IN') {
    if (language === 'hi-IN') {
        return 'Paisa nahi mila, kaam mein chot, naukari se nikala, overtime nahi diya, unsafe kaam ki jagah, discrimination ya harassment, child labour, thekedaar ka shoshan, ya koi aur samasya.';
    }
    return 'Unpaid wages, workplace injury, wrongful termination, unpaid overtime, unsafe conditions, discrimination or harassment, child labour, contractor exploitation, or any other issue.';
}

function getSupportedRightsTopics(language = 'hi-IN') {
    if (language === 'hi-IN') {
        return 'Minimum wage, wages nahi mili, kaam mein chot, naukri se nikala, overtime, child labour, mahila adhikar, construction worker, ya koi bhi sawaal.';
    }
    return 'Minimum wages, unpaid wages, workplace injury, termination, overtime, child labour, women rights, construction worker welfare, or any question.';
}

function getGrievanceCategoryLabel(category, language = 'hi-IN') {
    const info = labourData.grievance_categories[category];
    if (!info) return category;
    return language === 'hi-IN' ? info.hindiName : info.name;
}

module.exports = {
    detectRightsOrGrievance,
    detectRightsTopic,
    detectGrievanceCategory,
    getRightsResponse,
    getAIRightsAnswer,
    fileGrievance,
    getGrievances,
    updateGrievanceStatus,
    buildGrievanceAcknowledgement,
    buildRightsWhatsAppMessage,
    getRightsGrievanceMenu,
    getSupportedGrievanceCategories,
    getSupportedRightsTopics,
    getGrievanceCategoryLabel
};
