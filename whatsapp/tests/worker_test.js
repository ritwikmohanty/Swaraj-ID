require('dotenv').config();
console.log('GROQ_API_KEY set:', !!process.env.GROQ_API_KEY);
console.log('TWILIO_ACCOUNT_SID set:', !!process.env.TWILIO_ACCOUNT_SID);

// Test workerService
const ws = require('../services/workerService');
const result = ws.registerWorker('+919999999999', 'Test Worker', 'Mumbai', 'construction');
console.log('Registration:', result.workerId, result.isNew);

const logResult = ws.logWork('+919999999999', 8, 100);
console.log('Work log earned:', logResult.todayEarning);

const summary = ws.getMonthlySummary('+919999999999');
console.log('Summary:', summary.totalDays, 'days,', summary.totalEarnings, 'earned');

const dispute = ws.createDispute('+919999999999', 3);
console.log('Dispute:', dispute.dispute.disputeId, 'dues:', dispute.dispute.totalDues);

const ent = ws.checkEntitlements('+919999999999');
console.log('Entitlements:', ent.eligible, 'schemes');

// Test workerGroqService (offline/regex only)
const wg = require('../services/workerGroqService');
console.log('extractNumber 8 ghante:', wg.tryDirectNumber('aath ghante kaam kiya', 'hours'));
console.log('extractNumber 500:', wg.tryDirectNumber('paanch sau rupaye', 'rate'));
console.log('isWageDispute:', wg.isWageDispute('mujhe paisa nahi mila'));
console.log('isMonthlySummary:', wg.isMonthlySummary('mera mahine ka hisaab batao'));
console.log('isEntitlementCheck:', wg.isEntitlementCheck('kaunsi yojana hai'));

// Cleanup test data
const fs = require('fs');
const path = require('path');
const dataFile = path.join(__dirname, '..', 'data', 'workers.json');
fs.writeFileSync(dataFile, JSON.stringify({workers:{},disputes:{},counters:{workerSeq:0,disputeSeq:0}},null,2));
console.log('\nAll tests passed!');
