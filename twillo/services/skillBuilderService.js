/**
 * Skill Builder Service
 * Detects skill-learning intent from voice, generates a 2-minute teaching script,
 * curates YouTube / resource links, and sends them via WhatsApp after the call.
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');

const MODEL = 'gemini-2.5-flash';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

let geminiClient = null;

function getClient() {
    if (!geminiClient) {
        geminiClient = new GoogleGenerativeAI(GEMINI_API_KEY);
    }
    return geminiClient;
}

// ── Static skill library (fallback when Groq is unavailable) ─────────

const SKILL_LIBRARY = {
    driving: {
        displayName: 'Driving',
        hindiName: 'Gaadi Chalana',
        intro: 'Aaj hum gaadi chalana seekhenge. Yeh skill aapko transport, delivery, aur cab jaise jobs mein bahut kaam aayegi.',
        steps: [
            'Pehle, traffic rules aur road signs samjho — yeh sabse zaroori hai.',
            'Dusra, clutch, accelerator, aur brake ka use practice karo — Marudhar Driving School ya Lal Dora area ke driving centres mein free trial milta hai.',
            'Teesra, parallel parking aur turning seekho — YouTube pe "Learn Driving in Hindi" search karo.',
            'Chauthaa, RTO approved driving course join karo — test aur licence milega.',
            'Paanchwa, daily practice karo — har din 30 minute practice se 2 hafte mein confidence aata hai.'
        ],
        resources: [
            { title: 'Learn Car Driving in Hindi - Complete Tutorial', url: 'https://www.youtube.com/watch?v=FXbMvISMtKA' },
            { title: 'Traffic Rules Explained in Hindi', url: 'https://www.youtube.com/watch?v=9wd4ZBSsPbs' },
            { title: 'RTO Driving Test Preparation', url: 'https://www.youtube.com/watch?v=3Pz_h3yBFyk' },
            { title: 'Defensive Driving Tips Hindi', url: 'https://www.youtube.com/watch?v=EaVZAQmGcGU' },
            { title: 'iLearnDriving - Free Lessons', url: 'https://www.youtube.com/@iLearnDriving' }
        ],
        jobs: 'Driving seekhne ke baad aap Ola/Uber driver, delivery partner (Swiggy/Zomato), school van driver, ya private chauffeur ban sakte hain.'
    },
    cooking: {
        displayName: 'Cooking',
        hindiName: 'Khana Banana',
        intro: 'Khana banana ek bahut hi valuable skill hai. Isse aap ghar ke liye cook kar sakte hain ya tiffin service shuru kar sakte hain.',
        steps: [
            'Pehle basic knife skills aur kitchen safety seekho.',
            'Dusra, dal, chawal, sabzi — basic dishes se shuru karo.',
            'Teesra, spices aur masalon ka istemal samjho.',
            'Chauthaa, hygiene aur food storage ke rules seekho.',
            'Paanchwa, YouTube pe Sanjeev Kapoor ya Hebbars Kitchen dekho.'
        ],
        resources: [
            { title: 'Hebbars Kitchen - Best Hindi Recipes', url: 'https://www.youtube.com/@hebbarskitchen' },
            { title: 'Nisha Madhulika - Authentic Indian Cooking', url: 'https://www.youtube.com/@nishamadhulika' },
            { title: 'Sanjeev Kapoor Khazana', url: 'https://www.youtube.com/@sanjeevkapoorkhazana' },
            { title: 'Street Food Recipes - Business Ideas', url: 'https://www.youtube.com/watch?v=U3x82B2Nkyc' },
            { title: 'FSSAI Food Safety Course (Free)', url: 'https://www.youtube.com/watch?v=Oq1lA0xGBac' }
        ],
        jobs: 'Khana banana seekhne ke baad aap tiffin service, canteen cook, catering helper, ya cloud kitchen mein kaam kar sakte hain.'
    },
    mobile_repair: {
        displayName: 'Mobile Repair',
        hindiName: 'Mobile Repair',
        intro: 'Mobile repair ek high-demand skill hai. Aaj kal har doosre haath mein smartphone hai, aur repair ka kaam hamesha rehta hai.',
        steps: [
            'Pehle smartphone hardware — screen, battery, motherboard — ke baare mein basics seekho.',
            'Dusra, basic tools — screwdriver kit, spudger, heat gun — kharidna seekho.',
            'Teesra, YouTube pe screen replacement aur battery change videos dekho.',
            'Chauthaa, ITI ya local technical institute mein 3-6 mahine ka course karo.',
            'Paanchwa, ek purana phone kharid ke practice karo.'
        ],
        resources: [
            { title: 'Mobile Repairing Course in Hindi', url: 'https://www.youtube.com/watch?v=wN1b8hSGvRE' },
            { title: 'Phone Motherboard Repair Basics', url: 'https://www.youtube.com/watch?v=8P1YM3O0Kak' },
            { title: 'NSDC Mobile Repair Certification', url: 'https://nsdcindia.org/sector/electronics' },
            { title: 'Screen Replacement Step by Step', url: 'https://www.youtube.com/watch?v=7hXIzNBWdmI' },
            { title: 'Mobile Repair Business Setup Guide', url: 'https://www.youtube.com/watch?v=CuZ-12VTtR4' }
        ],
        jobs: 'Mobile repair seekhne ke baad aap apni dukaan khol sakte hain, service centre mein kaam kar sakte hain, ya ghar pe hi repair karke paisa kama sakte hain.'
    },
    english_speaking: {
        displayName: 'English Speaking',
        hindiName: 'Angrezi Bolna',
        intro: 'English bolna seekhna aapki job opportunities aur salary dono badhata hai. Aaj se shuru karte hain.',
        steps: [
            'Pehle rozana 10 English words yaad karo — ek notebook mein likho.',
            'Dusra, English news YouTube pe suno — BBC Hindi phir BBC English.',
            'Teesra, mirror ke saamne bolne ki practice karo.',
            'Chauthaa, Duolingo ya ELSA Speak app free mein download karo.',
            'Paanchwa, English movies subtitles ke saath dekho.'
        ],
        resources: [
            { title: 'Spoken English in 30 Days - Hindi Medium', url: 'https://www.youtube.com/watch?v=J4pBYk3nIq0' },
            { title: 'Let\'s Talk English Channel', url: 'https://www.youtube.com/@letstalk' },
            { title: 'BBC Learning English (Free)', url: 'https://www.bbc.co.uk/learningenglish' },
            { title: 'English Grammar in Hindi', url: 'https://www.youtube.com/watch?v=x8JEBw47HwA' },
            { title: 'ELSA Speak App - AI English Coach', url: 'https://elsaspeak.com' }
        ],
        jobs: 'English bolna seekhne ke baad BPO, customer care, hospitality, aur office jobs mein bahut aasani hoti hai.'
    },
    computer_basics: {
        displayName: 'Computer Basics',
        hindiName: 'Computer Seekhna',
        intro: 'Computer aur typing seekhna aaj kal ki sabse zaroori skill hai. Isse aap sarkari naukri se lekar private jobs tak sab mein aage rahoge.',
        steps: [
            'Pehle mouse aur keyboard use karna seekho.',
            'Dusra, MS Word, MS Excel basics seekho — documents aur spreadsheets banana.',
            'Teesra, email banana aur Gmail use karna seekho.',
            'Chauthaa, Typing Master ya online typing tools se typing speed badhao.',
            'Paanchwa, YouTube pe free courses dekho ya PMKVY centre join karo.'
        ],
        resources: [
            { title: 'Computer Basics in Hindi for Beginners', url: 'https://www.youtube.com/watch?v=Y-FPvgNQpFQ' },
            { title: 'MS Excel Full Tutorial in Hindi', url: 'https://www.youtube.com/watch?v=7E4rXGvYiHk' },
            { title: 'MS Word Complete Tutorial Hindi', url: 'https://www.youtube.com/watch?v=Yfk52Ro2VT8' },
            { title: 'Free Typing Practice - Typing.com', url: 'https://www.typing.com' },
            { title: 'PMKVY Free Skill Courses', url: 'https://pmkvyofficial.org' }
        ],
        jobs: 'Computer seekhne ke baad data entry, office assistant, receptionist, ya government department mein kaam kar sakte hain.'
    },
    tailoring: {
        displayName: 'Tailoring & Stitching',
        hindiName: 'Silai Seekhna',
        intro: 'Silai ek aisi skill hai jo ghar se bhi kar sakte hain. Mahilaaon ke liye yeh ek bahut popular aur profitable option hai.',
        steps: [
            'Pehle basic machine operation — straight stitch, reverse, aur tension settings seekho.',
            'Dusra, basic measurements lena seekho — chest, waist, hip, length.',
            'Teesra, simple items — pillow cover, salwar, blouse — se shuru karo.',
            'Chauthaa, koi bhi design sunkar ya dekh ke reproduce karna seekho.',
            'Paanchwa, NIFT ya ITI Textile courses join kar sakte hain.'
        ],
        resources: [
            { title: 'Silai Seekho Step by Step - Hindi', url: 'https://www.youtube.com/watch?v=aK4gJmRmXEA' },
            { title: 'Blouse Cutting and Stitching Tutorial', url: 'https://www.youtube.com/watch?v=pAmvCKjSCWQ' },
            { title: 'Salwar Kameez Stitching Course', url: 'https://www.youtube.com/watch?v=0P4_XxHaBEo' },
            { title: 'PMKVY Apparel Course (Free)', url: 'https://pmkvyofficial.org/sector/apparel' },
            { title: 'Tailoring Business from Home Guide', url: 'https://www.youtube.com/watch?v=kCuqY4uKGvA' }
        ],
        jobs: 'Silai seekhne ke baad ghar se boutique, schools mein uniform stitching, ya garment factory mein kaam kar sakte hain.'
    },
    plumbing: {
        displayName: 'Plumbing',
        hindiName: 'Plumbing Seekhna',
        intro: 'Plumbing ek high-income skill hai. Acche plumbers ki demand hamesha rehti hai aur earnings bhi achi hoti hain.',
        steps: [
            'Pehle basic tools — pipe wrench, plunger, pipe cutter — ka use seekho.',
            'Dusra, water supply aur drainage systems samjho.',
            'Teesra, leakage aur blockage fix karna seekho.',
            'Chauthaa, ITI plumbing trade mein 1 saal ka course karo.',
            'Paanchwa, kisi experienced plumber ke saath kaam karte hue on-job training lo.'
        ],
        resources: [
            { title: 'Plumbing Basics in Hindi', url: 'https://www.youtube.com/watch?v=S46PgQDWOYI' },
            { title: 'Pipe Fitting and Joints Tutorial', url: 'https://www.youtube.com/watch?v=wr55GCT_RqE' },
            { title: 'ITI Plumbing Trade Overview', url: 'https://www.youtube.com/watch?v=nRxBVkqpGgQ' },
            { title: 'NSDC Plumbing Certification', url: 'https://nsdcindia.org' },
            { title: 'Plumbing Business Setup Tips', url: 'https://www.youtube.com/watch?v=0DjX1xWiVm8' }
        ],
        jobs: 'Plumbing seekhne ke baad construction sites, housing societies, ya apni khud ki plumbing service shuru kar sakte hain.'
    },
    electrician: {
        displayName: 'Electrician Work',
        hindiName: 'Bijli Ka Kaam',
        intro: 'Electrician ka kaam ek respected aur high-earning skill hai. Aaj main aapko is career mein aane ka rasta bataunga.',
        steps: [
            'Pehle electrical safety rules — yeh sabse zaroori hai, galat wire se jan bhi ja sakti hai.',
            'Dusra, basic components — wire, switch, MCB, fuse — ko pehchanna seekho.',
            'Teesra, household wiring — fan, bulb, switch board connections — seekho.',
            'Chauthaa, ITI Electrician trade mein 2 saal ka course karo — government certified.',
            'Paanchwa, wireman licence ke liye State Electricity Board mein register karo.'
        ],
        resources: [
            { title: 'Electrician Course in Hindi - Basics', url: 'https://www.youtube.com/watch?v=CfhKf6-SYME' },
            { title: 'Home Wiring Complete Tutorial Hindi', url: 'https://www.youtube.com/watch?v=n2qM85POaYk' },
            { title: 'ITI Electrician Trade Details', url: 'https://www.youtube.com/watch?v=xHXq-8E-0vk' },
            { title: 'Electrical Safety Rules Hindi', url: 'https://www.youtube.com/watch?v=Y9rUHMbmB-U' },
            { title: 'NSDC Electrician Certification', url: 'https://nsdcindia.org/sector/construction' }
        ],
        jobs: 'Electrician ka kaam seekhne ke baad construction sites, factories, ya apni electrical maintenance service shuru kar sakte hain.'
    }
};

// ── Skill keyword detection ───────────────────────────────────────────

const SKILL_KEYWORDS = {
    driving: ['driving', 'gaadi', 'car chalana', 'drive', 'gaadi chalana', 'driver banna', 'vehicle', 'truck', 'bike chalana'],
    cooking: ['cooking', 'khana banana', 'cook', 'chef', 'kitchen', 'recipe', 'khana', 'baking', 'roti', 'sabzi'],
    mobile_repair: ['mobile repair', 'phone repair', 'mobile repairing', 'phone banana', 'mobile thik karna', 'mobile banana'],
    english_speaking: ['english', 'angrezi', 'english speaking', 'english bolna', 'spoken english', 'english seekhna'],
    computer_basics: ['computer', 'laptop', 'typing', 'excel', 'ms word', 'computer seekhna', 'computer chalana', 'data entry'],
    tailoring: ['tailoring', 'silai', 'stitching', 'sewing', 'kapde banana', 'blouse', 'darzi'],
    plumbing: ['plumbing', 'pipe', 'pani ka kaam', 'nala', 'plumber', 'fitting'],
    electrician: ['electrician', 'bijli ka kaam', 'wiring', 'electrical', 'electrician kaam', 'bijli']
};

/**
 * Detect which skill the caller wants to learn from speech
 * @param {string} speechText
 * @returns {string|null} skill key or null
 */
function detectSkillFromSpeech(speechText) {
    if (!speechText) return null;
    const text = speechText.toLowerCase();

    // Check if it is a learn/seekh intent
    const learnKeywords = ['learn', 'seekhna', 'sikhna', 'seekh', 'sikh', 'padhna', 'janana', 'banana', 'banna', 'karna chahta', 'karna chahti', 'kaise kare', 'kaise karu', 'skill', 'course', 'training', 'sikhaiye', 'bataye', 'help me learn'];
    const hasLearnIntent = learnKeywords.some(kw => text.includes(kw));

    // Direct skill phrasing — check even without "learn" keyword
    for (const [skill, keywords] of Object.entries(SKILL_KEYWORDS)) {
        const matchCount = keywords.filter(kw => text.includes(kw)).length;
        if (matchCount > 0 && (hasLearnIntent || matchCount >= 1)) {
            return skill;
        }
    }

    return null;
}

/**
 * Check if the speech contains a skill-building intent
 * @param {string} speechText
 * @returns {boolean}
 */
function isSkillBuildingIntent(speechText) {
    if (!speechText) return false;
    const text = speechText.toLowerCase();
    const learnTriggers = ['learn', 'seekhna', 'sikhna', 'seekh', 'skill', 'course', 'training', 'kaise kare', 'kaise karu', 'sikhaiye', 'bataye', 'help me learn', 'banana chahta', 'banana chahti', 'banna chahta', 'banna chahti'];
    return learnTriggers.some(kw => text.includes(kw));
}

/**
 * Build the 2-minute voice teaching script for a skill
 * @param {string} skillKey
 * @param {string} language
 * @returns {string[]} Array of TTS-safe segments (each ~25-30 seconds of speech)
 */
async function buildSkillTeachingScript(skillKey, language = 'hi-IN') {
    const client = getClient();
    const skill = SKILL_LIBRARY[skillKey];

    if (client && skill) {
        try {
            const langNote = language === 'hi-IN' ? 'Respond in simple conversational Hindi (Hinglish is fine).' : 'Respond in simple English.';
            const prompt = `You are a friendly skill trainer on a phone call in India. 
The caller wants to learn: ${skill.displayName} (${skill.hindiName}).
${langNote}

Create a 2-minute spoken teaching script (about 280-320 words) that:
1. Warmly introduces the skill and why it is valuable for daily-wage workers
2. Gives 4-5 clear actionable steps to get started 
3. Mentions free government schemes (PMKVY, NSDC) if relevant
4. Mentions specific YouTube channels or free apps to practice
5. Ends with encouragement and tells them to check WhatsApp for the resource links

Keep it conversational, warm, encouraging. No bullet points — just natural speech.
Do NOT include any symbols like *, #, or markdown. Plain text only.`;

            const model = client.getGenerativeModel({ model: MODEL });
            const result = await model.generateContent(prompt);
            const aiScript = result.response.text().trim();

            if (aiScript && aiScript.length > 100) {
                // Split into ~4 segments of roughly 30 seconds each
                return splitIntoSegments(aiScript, 4);
            }
        } catch (err) {
            console.error('[SkillBuilder] Gemini script generation failed:', err.message);
        }
    }

    // Fallback: use static library
    if (!skill) {
        const genericIntro = language === 'hi-IN'
            ? 'Aapne jo skill seekhni hai uske baare mein main aapko guide karunga. Yeh skill aapki life aur career mein bahut helpful rahegi.'
            : 'The skill you want to learn will be very helpful for your life and career.';
        return [genericIntro];
    }

    const segments = [];
    if (language === 'hi-IN') {
        segments.push(skill.intro);
        segments.push(`Yeh hain shuru karne ke steps: ${skill.steps.slice(0, 2).join('. ')}.`);
        segments.push(skill.steps.slice(2, 4).join('. ') + '.');
        segments.push(`${skill.steps[4] || ''}. ${skill.jobs}`);
        segments.push('Main aapko abhi WhatsApp par yeh sab resources bhej raha hoon. Videos aur links check karein. Mehnat karo, kamyabi zaroor milegi!');
    } else {
        segments.push(skill.intro);
        segments.push(`Here are the steps to get started: ${skill.steps.slice(0, 2).join('. ')}.`);
        segments.push(skill.steps.slice(2, 4).join('. ') + '.');
        segments.push(`${skill.steps[4] || ''}. ${skill.jobs}`);
        segments.push('I am sending all these resources to your WhatsApp right now. Check the videos and links. Work hard and success will follow!');
    }
    return segments;
}

/**
 * Split a long text into N roughly equal spoken segments
 */
function splitIntoSegments(text, numSegments) {
    const sentences = text.split(/(?<=[.!?।])\s+/);
    const perSegment = Math.ceil(sentences.length / numSegments);
    const segments = [];
    for (let i = 0; i < numSegments; i++) {
        const chunk = sentences.slice(i * perSegment, (i + 1) * perSegment).join(' ').trim();
        if (chunk) segments.push(chunk);
    }
    return segments;
}

/**
 * Get the WhatsApp message content for skill resources
 * @param {string} skillKey
 * @param {string} callerName  (optional)
 * @returns {string} Formatted WhatsApp message
 */
function buildWhatsAppResourceMessage(skillKey, callerName = null) {
    const skill = SKILL_LIBRARY[skillKey];
    if (!skill) {
        return `🎓 *Skill Builder Resources*\n\nHello! Here are some general learning resources.\nVisit: https://pmkvyofficial.org for free government skill courses.`;
    }

    const greeting = callerName ? `Namaste ${callerName}! 🙏` : `Namaste! 🙏`;

    let msg = `${greeting}\n\n`;
    msg += `🎓 *${skill.hindiName} (${skill.displayName})* — Learning Resources\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    msg += `📺 *YouTube Videos to Watch:*\n`;
    skill.resources.forEach((r, idx) => {
        msg += `\n${idx + 1}. ${r.title}\n🔗 ${r.url}\n`;
    });
    msg += `\n━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `💼 *Career Scope:*\n${skill.jobs}\n`;
    msg += `\n━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `🏛️ *Free Government Training:*\n`;
    msg += `• PMKVY (Pradhan Mantri Kaushal Vikas Yojana): https://pmkvyofficial.org\n`;
    msg += `• NSDC Skill Courses: https://nsdcindia.org\n`;
    msg += `• Skill India Portal: https://skillindia.gov.in\n\n`;
    msg += `📱 *Civic Helpline:* Kisi bhi help ke liye hamare number par dobara call karein.\n`;
    msg += `\n_Mehnat karo, kamyabi zaroor milegi! 💪_`;

    return msg;
}

/**
 * Get a display-friendly skill name
 */
function getSkillDisplayName(skillKey, language = 'hi-IN') {
    const skill = SKILL_LIBRARY[skillKey];
    if (!skill) return skillKey;
    return language === 'hi-IN' ? skill.hindiName : skill.displayName;
}

/**
 * Get list of supported skills for IVR menu
 */
function getSupportedSkillsList(language = 'hi-IN') {
    if (language === 'hi-IN') {
        return 'Gaadi chalana, Khana banana, Mobile repair, English bolna, Computer, Silai, Plumbing, ya Bijli ka kaam.';
    }
    return 'Driving, Cooking, Mobile Repair, English Speaking, Computer Basics, Tailoring, Plumbing, or Electrician work.';
}

module.exports = {
    detectSkillFromSpeech,
    isSkillBuildingIntent,
    buildSkillTeachingScript,
    buildWhatsAppResourceMessage,
    getSkillDisplayName,
    getSupportedSkillsList,
    SKILL_LIBRARY,
    SKILL_KEYWORDS
};
