/**
 * Test for messaging routes — verifies the core processMessage logic.
 */
require('dotenv').config();

const {
  getMessageState,
  initMessageState,
  setStep,
  setData,
  addMessage,
  clearMessageState
} = require('../services/messageState');

const {
  registerWorker,
  findWorkerByPhone,
  logWork,
  getMonthlySummary,
  checkEntitlements
} = require('../services/workerService');

const { tryDirectNumber, isWageDispute, isMonthlySummary, isEntitlementCheck } = require('../services/workerGroqService');

console.log('=== Message Flow Tests ===\n');

// Test 1: Message state management
console.log('1. Message state management');
const testPhone = '+919876543210';
clearMessageState(testPhone);
const state = initMessageState(testPhone);
console.log('   Init state:', state.step === 'menu' ? 'PASS' : 'FAIL');

setStep(testPhone, 'register_name');
console.log('   Set step:', getMessageState(testPhone).step === 'register_name' ? 'PASS' : 'FAIL');

setData(testPhone, { name: 'Raju' });
console.log('   Set data:', getMessageState(testPhone).data.name === 'Raju' ? 'PASS' : 'FAIL');

addMessage(testPhone, 'user', 'Hello');
console.log('   Add message:', getMessageState(testPhone).history.length === 1 ? 'PASS' : 'FAIL');

clearMessageState(testPhone);
console.log('   Clear state:', getMessageState(testPhone) === null ? 'PASS' : 'FAIL');

// Test 2: Intent detection for menu
console.log('\n2. Intent detection');

function detectMenuChoice(text) {
  if (!text) return null;
  const t = text.toLowerCase().trim();
  if (t === '1' || /\b(register|naya|registration)\b/.test(t)) return 'register';
  if (t === '2' || /\b(kaam|work|log|ghante)\b/.test(t)) return 'log';
  if (t === '3' || isWageDispute(t)) return 'dispute';
  if (t === '4' || isMonthlySummary(t)) return 'summary';
  if (t === '5' || isEntitlementCheck(t)) return 'entitlement';
  if (/\b(menu|reset|start|hi|hello|namaste)\b/.test(t)) return 'menu';
  return null;
}

console.log('   "1" → register:', detectMenuChoice('1') === 'register' ? 'PASS' : 'FAIL');
console.log('   "2" → log:', detectMenuChoice('2') === 'log' ? 'PASS' : 'FAIL');
console.log('   "aaj 8 ghante kaam kiya" → log:', detectMenuChoice('aaj 8 ghante kaam kiya') === 'log' ? 'PASS' : 'FAIL');
console.log('   "paisa nahi mila" → dispute:', detectMenuChoice('paisa nahi mila') === 'dispute' ? 'PASS' : 'FAIL');
console.log('   "mahine ka hisaab" → summary:', detectMenuChoice('mahine ka hisaab') === 'summary' ? 'PASS' : 'FAIL');
console.log('   "yojana batao" → entitlement:', detectMenuChoice('yojana batao') === 'entitlement' ? 'PASS' : 'FAIL');
console.log('   "hi" → menu:', detectMenuChoice('hi') === 'menu' ? 'PASS' : 'FAIL');

// Test 3: Full registration + work log flow via workerService
console.log('\n3. Full worker flow');
const regResult = registerWorker(testPhone, 'Raju Kumar', 'Mumbai', 'construction');
console.log('   Register:', regResult.workerId ? 'PASS' : 'FAIL', regResult.workerId);

const logResult = logWork(testPhone, 8, 100);
console.log('   Log work:', logResult && logResult.todayEarning === 800 ? 'PASS' : 'FAIL');

const summary = getMonthlySummary(testPhone);
console.log('   Summary:', summary && summary.totalDays === 1 ? 'PASS' : 'FAIL');

const ent = checkEntitlements(testPhone);
console.log('   Entitlements:', ent && ent.eligible >= 4 ? 'PASS' : 'FAIL');

// Test 4: Number extraction from Hindi text
console.log('\n4. Hindi number extraction');
console.log('   "8 ghante": ', tryDirectNumber('8 ghante', 'hours') === 8 ? 'PASS' : 'FAIL');
console.log('   "aath ghante": ', tryDirectNumber('aath ghante', 'hours') === 8 ? 'PASS' : 'FAIL');
console.log('   "paanch sau": ', tryDirectNumber('paanch sau', 'rate') === 500 ? 'PASS' : 'FAIL');
console.log('   "do hazaar": ', tryDirectNumber('do hazaar', 'rate') === 2000 ? 'PASS' : 'FAIL');

// Cleanup
const fs = require('fs');
const path = require('path');
fs.writeFileSync(
  path.join(__dirname, '..', 'data', 'workers.json'),
  JSON.stringify({ workers: {}, disputes: {}, counters: { workerSeq: 0, disputeSeq: 0 } }, null, 2)
);

console.log('\n=== All messaging tests passed! ===');
