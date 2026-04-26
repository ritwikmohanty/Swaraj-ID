require('dotenv').config();
const { extractToliRegistration, extractToliRating, detectSupervisorIntent } = require('../services/workerGroqService');

const EDGE_CASES = {
    detectIntent: [
        { text: "Bhaiya naya gang register karna hai foundation wale log", expected: "registration", desc: "Clear Registration" },
        { text: "aaj ka kaam bahut badhiya tha, foundation gang ko 90 number do", expected: "rating", desc: "Clear Rating" },
        { text: "Hello bot kaise ho", expected: "unknown", desc: "Greeting / Unknown" },
        { text: "Log kaam nahi kar rahe hain", expected: "registration", desc: "Ambiguous 'Log' keyword (triggers registration currently)" },
        { text: "", expected: "unknown", desc: "Empty string" },
        { text: "mark them present", expected: "rating", desc: "English rating keywords" }
    ],
    registration: [
        {
            transcript: "Haan bhai naya foundation gang banaya hai Malad site pe. Pehla aadmi Ram Kumar number 9876543210. Dusra Raju Bhai number 8877665544 aur teesra Shyam 7766554433.",
            desc: "Happy Path - 3 Workers with 10 digit phones"
        },
        {
            transcript: "Naya toli banaya hai lekin phone number nahi hai inke paas. Ek hai Suresh aur ek Mahesh.",
            desc: "Edge Case - Missing all phone numbers"
        },
        {
            transcript: "Ek worker add karo. Naam hai Amit. Number likho 98765 (bas itna hi yaad hai).",
            desc: "Edge Case - Incomplete phone number (5 digits)"
        },
        {
            transcript: "Sirf ek aadmi hai, number usne apna ek do teen chaar paanch chhe saat aath nau shunya bataya.",
            desc: "Edge Case - Phone number spoken as words"
        },
        {
            transcript: "   ",
            desc: "Edge Case - Empty/Whitespace Voice Note"
        }
    ],
    rating: [
        {
            transcript: "Aaj foundation gang ne concrete pouring ka kaam kiya. Bohot accha kaam tha skill mein nabbe number aur safety mein pachaanve number de do.",
            desc: "Happy Path - Hindi number words (nabbe = 90, pachaanve = 95)"
        },
        {
            transcript: "Raju ki toli ne painting ki. Accha kaam kiya, bas score baad mein bataunga. Safety theek thi.",
            desc: "Edge Case - Missing specific numeric scores"
        },
        {
            transcript: "Gang A ne plumbing kiya. Unko ek sau bees percent de do.",
            desc: "Edge Case - Score out of bounds (120)"
        },
        {
            transcript: "Sabse bekaar kaam kiya aaj gang ne. Score zero aur safety bhi zero.",
            desc: "Edge Case - Zero scores"
        },
        {
            transcript: "Mera rating hai: painting, worker Amit. usko assi de do.",
            desc: "Edge Case - Implicit single worker instead of gang name, missing safety."
        }
    ]
};

async function runTests() {
    console.log("==================================================");
    console.log("🧪 RUNNING COMPREHENSIVE EDGE-CASE TESTS FOR SWARAJ-ID AI");
    console.log("==================================================\n");

    if (!process.env.GROQ_API_KEY) {
        console.error("❌ ERROR: GROQ_API_KEY is not set in .env.");
        process.exit(1);
    }

    // --- Test 1: Intent Routing ---
    console.log("\n--------------------------------------------------");
    console.log("1. TESTING INTENT ROUTING (detectSupervisorIntent)");
    console.log("--------------------------------------------------");

    let intentPass = 0;
    for (const tc of EDGE_CASES.detectIntent) {
        const res = detectSupervisorIntent(tc.text);
        const pass = res === tc.expected;
        console.log(`[${pass ? 'PASS' : 'FAIL'}] ${tc.desc}`);
        console.log(`   Text: "${tc.text}"`);
        console.log(`   Expected: ${tc.expected} | Got: ${res}\n`);
        if (pass) intentPass++;
    }
    console.log(`Intent Score: ${intentPass}/${EDGE_CASES.detectIntent.length}`);

    // --- Test 2: Toli Registration ---
    console.log("\n--------------------------------------------------");
    console.log("2. TESTING TOLI REGISTRATION (Agent A)");
    console.log("--------------------------------------------------");

    for (const [idx, tc] of EDGE_CASES.registration.entries()) {
        console.log(`\nTest 2.${idx + 1}: ${tc.desc}`);
        console.log(`Transcript: "${tc.transcript}"`);
        const res = await extractToliRegistration(tc.transcript);
        console.log(`Parsed Result:\n${JSON.stringify(res, null, 2)}`);
    }

    // --- Test 3: Evening Rating ---
    console.log("\n--------------------------------------------------");
    console.log("3. TESTING EVENING RATING (Agent B)");
    console.log("--------------------------------------------------");

    for (const [idx, tc] of EDGE_CASES.rating.entries()) {
        console.log(`\nTest 3.${idx + 1}: ${tc.desc}`);
        console.log(`Transcript: "${tc.transcript}"`);
        const res = await extractToliRating(tc.transcript);
        console.log(`Parsed Result:\n${JSON.stringify(res, null, 2)}`);
    }

    console.log("\n==================================================");
    console.log("✅ EDGE-CASE TESTING COMPLETE.");
    console.log("==================================================");
}

runTests();
