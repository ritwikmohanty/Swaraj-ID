const fs = require('fs');

const BASE_URL = 'http://localhost:3003';
const CALL_SID = `CA${Math.random().toString(36).substring(2, 15)}${Math.random().toString(36).substring(2, 15)}`;
const FROM_NUMBER = '+919876543210';

async function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function sendTwilioRequest(endpoint, params) {
    const defaultParams = {
        CallSid: CALL_SID,
        From: FROM_NUMBER,
        ...params
    };

    console.log(`\n\x1b[36m--- Sending POST to ${endpoint} ---\x1b[0m`);
    console.log(`Payload:`, defaultParams);

    const formParams = new URLSearchParams();
    for (const key in defaultParams) {
        formParams.append(key, defaultParams[key]);
    }

    try {
        const response = await fetch(`${BASE_URL}${endpoint}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: formParams
        });

        const text = await response.text();
        console.log(`\n\x1b[32m--- Response (TwiML XML) ---\x1b[0m`);
        console.log(text);
        return text;
    } catch (error) {
        console.error('\x1b[31mError connecting to server:\x1b[0m', error.message);
        console.log('Is the server running? Start it with: npm start');
        process.exit(1);
    }
}

async function runSimulation() {
    console.log("\x1b[1m\x1b[35m=== Starting Twilio Call Simulation ===\x1b[0m");
    console.log(`Call SID: ${CALL_SID}`);
    console.log(`Caller: ${FROM_NUMBER}`);

    // 1. Initial Call (Welcome Menu)
    await sendTwilioRequest('/voice', {});
    await delay(2000); // Wait 2 seconds to simulate listening to IVR

    // 2. User presses 4 for BMC Complaints
    console.log("\n\x1b[33m>>> Action: User presses '4' (BMC Grievances) <<<\x1b[0m");
    await sendTwilioRequest('/voice/module-select', { Digits: '4' });
    await delay(3000);

    // 3. User speaks about a pothole in a specific area
    console.log("\n\x1b[33m>>> Action: User speaks: 'Dharavi mein sadak par bahut bada gaddha hai' <<<\x1b[0m");
    await sendTwilioRequest('/voice/process-speech', {
        SpeechResult: 'Dharavi mein sadak par bahut bada gaddha hai',
        Language: 'hi-IN'
    });
    await delay(4000);

    // 4. User says 'Yes' for SMS follow-up 
    console.log("\n\x1b[33m>>> Action: User speaks: 'Haan' (Yes) <<<\x1b[0m");
    await sendTwilioRequest('/voice/handle-followup', {
        SpeechResult: 'Haan',
        Language: 'hi-IN'
    });
    await delay(2000);

    // 5. Call ends
    console.log("\n\x1b[33m>>> Action: Call ends <<<\x1b[0m");
    await sendTwilioRequest('/voice/call-status', {
        CallStatus: 'completed'
    });

    console.log("\n\x1b[1m\x1b[35m=== Call Simulation Complete ===\x1b[0m");
}

runSimulation();
