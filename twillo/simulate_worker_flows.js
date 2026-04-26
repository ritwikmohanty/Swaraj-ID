/**
 * Worker Flow Simulation — Tests ALL 5 worker flows end-to-end.
 * Simulates Twilio webhook requests against localhost:3001.
 * 
 * Usage: node simulate_worker_flows.js
 * Pre-requisite: Server running (npm start)
 */

const BASE_URL = 'http://localhost:3003';
const CALL_SID = `CA${Math.random().toString(36).substring(2, 15)}${Date.now().toString(36)}`;
const FROM_NUMBER = '+919876543210';

async function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

async function post(endpoint, params = {}) {
    const body = new URLSearchParams({ CallSid: CALL_SID, From: FROM_NUMBER, ...params });
    console.log(`\n\x1b[36m─── POST ${endpoint} ───\x1b[0m`);
    console.log('Payload:', Object.fromEntries(body));

    try {
        const res = await fetch(`${BASE_URL}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body
        });
        const text = await res.text();
        // Extract just the Say text for readability
        const sayMatches = text.match(/<Say[^>]*>([^<]+)<\/Say>/g) || [];
        const spoken = sayMatches.map(m => m.replace(/<[^>]+>/g, '')).join(' | ');
        console.log(`\x1b[32m  TTS: ${spoken}\x1b[0m`);
        return text;
    } catch (e) {
        console.error('\x1b[31mServer not running?\x1b[0m', e.message);
        process.exit(1);
    }
}

async function run() {
    console.log('\x1b[1m\x1b[35m╔══════════════════════════════════════════════════╗\x1b[0m');
    console.log('\x1b[1m\x1b[35m║   WORKER IVR FLOW SIMULATION — ALL 5 FLOWS       ║\x1b[0m');
    console.log('\x1b[1m\x1b[35m╚══════════════════════════════════════════════════╝\x1b[0m');
    console.log(`Call SID: ${CALL_SID} | Phone: ${FROM_NUMBER}\n`);

    // ────────────────────────────────────────────
    // FLOW 1: Worker Onboarding
    // ────────────────────────────────────────────
    console.log('\x1b[1m\x1b[33m▶ FLOW 1: WORKER ONBOARDING\x1b[0m');

    // Call → Main menu
    await post('/voice');
    await delay(1000);



    // Press 1 → New Registration
    console.log('\n\x1b[33m>>> User presses 1 (Registration) <<<\x1b[0m');
    await post('/worker/select', { Digits: '1' });
    await delay(1000);

    // Step 1: Provide name
    console.log('\n\x1b[33m>>> User speaks: "Mera naam Ramesh Kumar hai" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Mera naam Ramesh Kumar hai' });
    await delay(2000);

    // Step 2: Provide city
    console.log('\n\x1b[33m>>> User speaks: "Mumbai mein kaam karta hoon" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Mumbai mein kaam karta hoon' });
    await delay(2000);

    // Step 3: Provide work type
    console.log('\n\x1b[33m>>> User speaks: "Construction ka kaam karta hoon, rajmistri hoon" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Construction ka kaam karta hoon, rajmistri hoon' });
    await delay(2000);

    // Step 4: Provide age
    console.log('\n\x1b[33m>>> User speaks: "Meri umar 35 saal hai" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Meri umar 35 saal hai' });
    await delay(2000);

    // Step 5: Provide Aadhaar
    console.log('\n\x1b[33m>>> User speaks: "Aadhaar ke last four digits hain 7890" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Aadhaar ke last four digits hain 7890' });
    await delay(2000);

    console.log('\x1b[32m✅ FLOW 1 COMPLETE\x1b[0m\n');

    // ────────────────────────────────────────────
    // FLOW 2: Daily Work Log
    // ────────────────────────────────────────────
    console.log('\x1b[1m\x1b[33m▶ FLOW 2: DAILY WORK LOG\x1b[0m');

    await post('/voice');


    console.log('\n\x1b[33m>>> User presses 2 (Daily Log) <<<\x1b[0m');
    await post('/worker/select', { Digits: '2' });
    await delay(1000);

    // Step 1: Hours
    console.log('\n\x1b[33m>>> User speaks: "Aaj aath ghante kaam kiya" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Aaj aath ghante kaam kiya' });
    await delay(2000);

    // Step 2: Rate
    console.log('\n\x1b[33m>>> User speaks: "Din ka rate chhe sau pachaas tha" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Din ka rate chhe sau pachaas tha' });
    await delay(2000);

    // Step 3: Work description
    console.log('\n\x1b[33m>>> User speaks: "Plaster ka kaam kiya Andheri mein" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Plaster ka kaam kiya Andheri mein' });
    await delay(2000);

    console.log('\x1b[32m✅ FLOW 2 COMPLETE\x1b[0m\n');

    // ────────────────────────────────────────────
    // FLOW 3: Wage Dispute
    // ────────────────────────────────────────────
    console.log('\x1b[1m\x1b[33m▶ FLOW 3: WAGE DISPUTE\x1b[0m');

    await post('/voice');


    console.log('\n\x1b[33m>>> User presses 3 (Wage Dispute) <<<\x1b[0m');
    await post('/worker/select', { Digits: '3' });
    await delay(1000);

    // Step 1: Unpaid days
    console.log('\n\x1b[33m>>> User speaks: "Paanch din ka paisa nahi mila" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Paanch din ka paisa nahi mila' });
    await delay(2000);

    // Step 2: Employer name
    console.log('\n\x1b[33m>>> User speaks: "Sharma Contractor ka kaam tha" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Sharma Contractor ka kaam tha' });
    await delay(2000);

    // Step 3: Employer phone
    console.log('\n\x1b[33m>>> User speaks: "Unka number nahi hai mere paas" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Unka number nahi hai mere paas' });
    await delay(2000);

    // Step 4: Site location
    console.log('\n\x1b[33m>>> User speaks: "Andheri East mein tha kaam" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Andheri East mein tha kaam' });
    await delay(2000);

    // Step 5: Amount
    console.log('\n\x1b[33m>>> User speaks: "Teen hazaar rupaye baaki hai" <<<\x1b[0m');
    await post('/worker/process', { SpeechResult: 'Teen hazaar rupaye baaki hai' });
    await delay(2000);

    console.log('\x1b[32m✅ FLOW 3 COMPLETE\x1b[0m\n');

    // ────────────────────────────────────────────
    // FLOW 4: Monthly Summary
    // ────────────────────────────────────────────
    console.log('\x1b[1m\x1b[33m▶ FLOW 4: MONTHLY SUMMARY\x1b[0m');

    await post('/voice');


    console.log('\n\x1b[33m>>> User presses 4 (Monthly Summary) <<<\x1b[0m');
    await post('/worker/select', { Digits: '4' });
    await delay(2000);

    // Summary is single-turn, handled by /worker/process-single
    await post('/worker/process-single');
    await delay(2000);

    console.log('\x1b[32m✅ FLOW 4 COMPLETE\x1b[0m\n');

    // ────────────────────────────────────────────
    // FLOW 5: Entitlement Check
    // ────────────────────────────────────────────
    console.log('\x1b[1m\x1b[33m▶ FLOW 5: ENTITLEMENT CHECK\x1b[0m');

    await post('/voice');


    console.log('\n\x1b[33m>>> User presses 5 (Entitlement Check) <<<\x1b[0m');
    await post('/worker/select', { Digits: '5' });
    await delay(2000);

    // Entitlement is single-turn
    await post('/worker/process-single');
    await delay(2000);

    console.log('\x1b[32m✅ FLOW 5 COMPLETE\x1b[0m\n');

    // ────────────────────────────────────────────
    // Check admin endpoints
    // ────────────────────────────────────────────
    console.log('\x1b[1m\x1b[33m▶ ADMIN ENDPOINTS CHECK\x1b[0m');

    const workersRes = await fetch(`${BASE_URL}/admin/workers`);
    const workers = await workersRes.json();
    console.log(`\x1b[32m  Workers registered: ${workers.count}\x1b[0m`);
    if (workers.workers?.[0]) {
        console.log(`  → ${workers.workers[0].workerId} | ${workers.workers[0].name} | ${workers.workers[0].workTypeLabel}`);
    }

    const disputesRes = await fetch(`${BASE_URL}/admin/disputes`);
    const disputesData = await disputesRes.json();
    console.log(`\x1b[32m  Open disputes: ${disputesData.count}\x1b[0m`);
    if (disputesData.disputes?.[0]) {
        console.log(`  → ${disputesData.disputes[0].disputeId} | ${disputesData.disputes[0].employerName} | Rs ${disputesData.disputes[0].totalDue}`);
    }

    // End call
    await post('/voice/call-status', { CallStatus: 'completed' });

    console.log('\n\x1b[1m\x1b[35m╔══════════════════════════════════════════════════╗\x1b[0m');
    console.log('\x1b[1m\x1b[35m║   ALL 5 FLOWS SIMULATION COMPLETE                ║\x1b[0m');
    console.log('\x1b[1m\x1b[35m╚══════════════════════════════════════════════════╝\x1b[0m');
}

run();
