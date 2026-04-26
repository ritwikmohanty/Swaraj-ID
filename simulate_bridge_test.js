/**
 * Simulate Skill Builder → WhatsApp Bridge Flow
 * 
 * Tests the complete chain:
 *   1. IVR skill builder generates WhatsApp resource message
 *   2. Event Bridge sends it to WhatsApp server
 *   3. WhatsApp server's /internal/event endpoint receives and processes it
 * 
 * Run: node simulate_bridge_test.js
 */

const BASE = 'http://localhost';
const IVR_PORT = 3003;
const WA_PORT = 3002;
const GATEWAY_PORT = 3000;

const BRIDGE_SECRET = 'civic-bridge-2026';

// ── Colors ──────────────────────────────────────────────────────────
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

function pass(msg) { console.log(`  ${GREEN}✓${RESET} ${msg}`); }
function fail(msg, err) { console.log(`  ${RED}✗${RESET} ${msg}${err ? ': ' + err : ''}`); }
function info(msg) { console.log(`  ${CYAN}ℹ${RESET} ${msg}`); }
function header(msg) { console.log(`\n${BOLD}${YELLOW}═══ ${msg} ═══${RESET}`); }

async function httpGet(url) {
  const resp = await fetch(url, { signal: AbortSignal.timeout(3000) });
  return { status: resp.status, data: await resp.json() };
}

async function httpPost(url, body, headers = {}) {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000)
  });
  return { status: resp.status, data: await resp.json() };
}

// ── Test 1: Health Checks ───────────────────────────────────────────
async function testHealthChecks() {
  header('Test 1: Server Health Checks');

  try {
    const gateway = await httpGet(`${BASE}:${GATEWAY_PORT}/health`);
    if (gateway.data.gateway === 'ok') pass('Gateway is up');
    else fail('Gateway health check failed');
  } catch (e) { fail('Gateway not reachable', e.message); }

  try {
    const ivr = await httpGet(`${BASE}:${IVR_PORT}/health`);
    if (ivr.data.status === 'ok') pass('IVR server is up');
    else fail('IVR health check failed');
  } catch (e) { fail('IVR server not reachable', e.message); }

  try {
    const wa = await httpGet(`${BASE}:${WA_PORT}/health`);
    if (wa.data.status === 'ok') pass('WhatsApp server is up');
    else fail('WhatsApp health check failed');
  } catch (e) { fail('WhatsApp server not reachable', e.message); }
}

// ── Test 2: Internal Event Endpoint ─────────────────────────────────
async function testInternalEndpoint() {
  header('Test 2: Internal Event Endpoint');

  // 2a: Without secret should be rejected
  try {
    const resp = await httpPost(`${BASE}:${WA_PORT}/internal/event`, {
      event: 'test', payload: {}
    });
    if (resp.status === 403) pass('Unauthorized request correctly rejected (403)');
    else fail(`Expected 403, got ${resp.status}`);
  } catch (e) { fail('Internal endpoint not reachable', e.message); }

  // 2b: With secret should work
  try {
    const resp = await httpPost(`${BASE}:${WA_PORT}/internal/event`, {
      event: 'skill_resources',
      payload: {
        phone: '+919999999999',
        skillKey: 'driving',
        message: '🚗 Test: Driving skill resources from bridge test'
      },
      source: 'test-script',
      timestamp: new Date().toISOString()
    }, { 'X-Bridge-Secret': BRIDGE_SECRET });

    if (resp.status === 200 && resp.data.success) pass('Skill resources event accepted with correct secret');
    else fail(`Unexpected response: ${JSON.stringify(resp.data)}`);
  } catch (e) { fail('Internal event POST failed', e.message); }

  // 2c: Unknown event type
  try {
    const resp = await httpPost(`${BASE}:${WA_PORT}/internal/event`, {
      event: 'unknown_event',
      payload: {},
      source: 'test',
      timestamp: new Date().toISOString()
    }, { 'X-Bridge-Secret': BRIDGE_SECRET });

    if (resp.status === 400) pass('Unknown event type correctly rejected (400)');
    else fail(`Expected 400, got ${resp.status}`);
  } catch (e) { fail('Unknown event test failed', e.message); }

  // 2d: Internal health endpoint
  try {
    const resp = await httpGet(`${BASE}:${WA_PORT}/internal/health`);
    if (resp.data.status === 'ok') pass('Internal health endpoint works');
    else fail('Internal health check unexpected response');
  } catch (e) { fail('Internal health not reachable', e.message); }
}

// ── Test 3: Gateway Proxy Routing ───────────────────────────────────
async function testGatewayRouting() {
  header('Test 3: Gateway Proxy Routing');

  // 3a: /internal/event via gateway → should reach WA server
  try {
    const resp = await httpPost(`${BASE}:${GATEWAY_PORT}/internal/event`, {
      event: 'skill_resources',
      payload: {
        phone: '+919999999999',
        skillKey: 'cooking',
        message: '🍳 Test via gateway: Cooking resources'
      },
      source: 'gateway-test',
      timestamp: new Date().toISOString()
    }, { 'X-Bridge-Secret': BRIDGE_SECRET });

    if (resp.status === 200 && resp.data.success) pass('Gateway correctly proxied /internal → WhatsApp server');
    else fail(`Gateway proxy failed: ${JSON.stringify(resp.data)}`);
  } catch (e) { fail('Gateway proxy to internal failed', e.message); }

  // 3b: /sms via gateway → should reach WA server
  // (Just check connectivity, not actual Twilio webhook handling)
  try {
    const resp = await fetch(`${BASE}:${GATEWAY_PORT}/sms/incoming`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'Body=test&From=whatsapp:+919999999999',
      signal: AbortSignal.timeout(3000)
    });
    // WhatsApp server should respond (200 with TwiML or some response)
    if (resp.status < 500) pass(`Gateway proxied /sms → WhatsApp server (status: ${resp.status})`);
    else fail(`Gateway /sms proxy returned ${resp.status}`);
  } catch (e) { fail('Gateway /sms proxy failed', e.message); }
}

// ── Test 4: Event Bridge Module ─────────────────────────────────────
async function testEventBridge() {
  header('Test 4: Event Bridge (IVR → WhatsApp)');

  // Test the event bridge by calling it directly
  try {
    // Simulate what the IVR server's eventBridge.js does
    const resp = await httpPost(`${BASE}:${WA_PORT}/internal/event`, {
      event: 'grievance_filed',
      payload: {
        workerPhone: '+919999999999',
        grievanceId: 'GRV-TEST-0001',
        category: 'wages_not_paid',
        description: 'Test grievance: 3 months wages not paid by contractor'
      },
      source: 'ivr-server',
      timestamp: new Date().toISOString()
    }, { 'X-Bridge-Secret': BRIDGE_SECRET });

    if (resp.status === 200 && resp.data.success) pass('Grievance event processed successfully');
    else fail(`Grievance event failed: ${JSON.stringify(resp.data)}`);
  } catch (e) { fail('Grievance event bridge failed', e.message); }

  // Rights info event
  try {
    const resp = await httpPost(`${BASE}:${WA_PORT}/internal/event`, {
      event: 'rights_info',
      payload: {
        phone: '+919999999999',
        message: '📋 Test: Labour rights information — Minimum Wages Act, Building Workers Act...'
      },
      source: 'ivr-server',
      timestamp: new Date().toISOString()
    }, { 'X-Bridge-Secret': BRIDGE_SECRET });

    if (resp.status === 200 && resp.data.success) pass('Rights info event processed successfully');
    else fail(`Rights info event failed: ${JSON.stringify(resp.data)}`);
  } catch (e) { fail('Rights info event bridge failed', e.message); }
}

// ── Test 5: Skill Builder Resource Message Format ───────────────────
async function testSkillBuilderMessage() {
  header('Test 5: Skill Builder WhatsApp Message');

  // Load the skill builder service from IVR codebase to verify message format
  try {
    const { buildWhatsAppResourceMessage, getSkillDisplayName, SKILL_LIBRARY } = require('./twillo/services/skillBuilderService');
    
    const skills = Object.keys(SKILL_LIBRARY);
    info(`Skill Library has ${skills.length} skills: ${skills.join(', ')}`);

    for (const skill of skills) {
      const msg = buildWhatsAppResourceMessage(skill, null);
      const linkCount = (msg.match(/https?:\/\//g) || []).length;
      if (msg && linkCount >= 5) {
        pass(`${skill}: message generated with ${linkCount} links`);
      } else {
        fail(`${skill}: only ${linkCount} links in message`);
      }
    }
  } catch (e) { fail('Could not load skillBuilderService', e.message); }
}

// ── Run All Tests ───────────────────────────────────────────────────
async function main() {
  console.log(`\n${BOLD}🌉 Civic Voice Platform — Bridge Test Suite${RESET}`);
  console.log(`   Gateway: :${GATEWAY_PORT} | IVR: :${IVR_PORT} | WhatsApp: :${WA_PORT}\n`);

  // Test 5 doesn't need servers running
  await testSkillBuilderMessage();

  // These tests need servers running
  console.log(`\n${YELLOW}Note: Tests 1-4 require all three servers to be running.${RESET}`);
  console.log(`${YELLOW}Run: npm start (from project root)${RESET}\n`);

  try {
    await testHealthChecks();
    await testInternalEndpoint();
    await testGatewayRouting();
    await testEventBridge();
  } catch (e) {
    console.log(`\n${RED}Some tests failed — make sure all servers are running.${RESET}`);
    console.log(`${CYAN}Start with: cd ${process.cwd()} && npm start${RESET}`);
  }

  console.log(`\n${BOLD}${GREEN}═══ Test Suite Complete ═══${RESET}\n`);
}

main().catch(console.error);
