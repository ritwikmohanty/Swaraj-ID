const http = require('http');

const PORT = parseInt(process.env.PORT) || 3001;
const MOCK_PHONE = "whatsapp:+919876543210";

/**
 * Helper to send a mock Twilio POST request to the /sms endpoint
 */
function sendSms(bodyText) {
    return new Promise((resolve, reject) => {
        const postData = new URLSearchParams({
            From: MOCK_PHONE,
            Body: bodyText,
            MessageSid: 'SM1234567890abcdef'
        }).toString();

        const options = {
            hostname: 'localhost',
            port: PORT,
            path: '/sms',
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(postData)
            }
        };

        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                // Simple extraction of the text inside the <Message>...</Message> TwiML tag
                const match = data.match(/<Message>(.*?)<\/Message>/s);
                resolve(match ? match[1].trim() : data);
            });
        });

        req.on('error', (e) => reject(e));
        req.write(postData);
        req.end();
    });
}

/**
 * Runs the Multi-Turn Conversational State Test
 */
async function runTest() {
    console.log("==================================================");
    console.log("🧪 E2E TESTING: SUPERVISOR STATE MACHINE");
    console.log("==================================================\n");

    try {
        console.log("--- TEST SUITE 1: HAPPY PATH MULTI-TURN RATING ---");

        // Round 1: Give an incomplete rating (triggers AWAITING_CORRECTION)
        const transcript1 = "Aaj foundation gang ne painting ka kaam kiya.";
        console.log(`[Supervisor | IDLE]: "${transcript1}"`);
        console.log("⏳ Waiting for Agent B & State Machine...");
        const reply1 = await sendSms(transcript1);
        console.log(`\\n[Bot | AWAITING_CORRECTION]:\\n${reply1}\\n`);

        // Round 2: Provide the missing fields
        const transcript2 = "Skill me assi aur safety me pachaanve do.";
        console.log(`[Supervisor | AWAITING_CORRECTION]: "${transcript2}"`);
        console.log("⏳ Waiting for Agent B logic...");
        const reply2 = await sendSms(transcript2);
        console.log(`\\n[Bot | AWAITING_RATING_CONFIRMATION]:\\n${reply2}\\n`);

        // Round 3: Confirm the rating with 'yes'
        const transcript3 = "Haan bilkul sahi hai.";
        console.log(`[Supervisor | AWAITING_RATING_CONFIRMATION]: "${transcript3}"`);
        console.log("⏳ Verifying confirmation...");
        const reply3 = await sendSms(transcript3);
        console.log(`\\n[Bot | IDLE (Completed)]:\\n${reply3}\\n`);

        console.log("--- TEST SUITE 2: EDGE CASE - JUMPING CONTEXT DURING CORRECTION ---");
        // Round 4: Give an incomplete rating
        const transcript4 = "Raju ki toli ne plumbing ki aaj.";
        console.log(`[Supervisor | IDLE]: "${transcript4}"`);
        const reply4 = await sendSms(transcript4);
        console.log(`\\n[Bot | AWAITING_CORRECTION]:\\n${reply4}\\n`);

        // Round 5: Instead of giving the score, they randomly say they want to register a new gang.
        const transcript5 = "Are bhaiyon naya gang aaya hai, unko register karo.";
        console.log(`[Supervisor | AWAITING_CORRECTION]: "${transcript5}"`);
        console.log("⏳ Does the bot get confused or try to extract a score out of this?");
        const reply5 = await sendSms(transcript5);
        console.log(`\\n[Bot | AWAITING_CORRECTION (Still missing scores)]:\\n${reply5}\\n`);

        console.log("--- TEST SUITE 3: EDGE CASE - INVALID CONFIRMATION ---");
        // Let's force it to AWAITING_RATING_CONFIRMATION
        await sendSms("Raju ki toli plumbing ki score 50 aur safety 50.");

        // Round 6: Supervisor says something completely unrelated instead of YES
        const transcript6 = "Ek aur worker add karo.";
        console.log(`[Supervisor | AWAITING_RATING_CONFIRMATION]: "${transcript6}"`);
        console.log("⏳ Does the bot treat this as a NO/CORRECTION instead of a YES?");
        const reply6 = await sendSms(transcript6);
        console.log(`\\n[Bot | AWAITING_RATING_CONFIRMATION (Rejected YES, sent to correction loops)]:\\n${reply6}\\n`);


        console.log("✅ EDGE CASE TEST SUITE COMPLETED!");

    } catch (err) {
        console.error("❌ Test Failed Server not reachable? ", err.message);
    }
}

runTest();
