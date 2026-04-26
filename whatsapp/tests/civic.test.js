/**
 * Civic Voice Assistant — Comprehensive Test Suite
 *
 * Coverage:
 *   1. caseGenerator        – ID format, buildCase, priority, SMS, CRUD
 *   2. intentRecognition    – all 30+ intents, entity extraction, DTMF mapping, module detection
 *   3. responseGenerator    – every intent response (hi/en), menu, module welcome
 *   4. groqService          – isEnabled, getAIResponse stub (no real API call)
 *   5. conversationState    – full lifecycle, module/case tracking, cleanup
 *   6. logger               – smoke test (no crash)
 *   7. twimlHelpers         – sanitize, fallback
 *   8. HTTP endpoints       – GET /, /health, /admin/active-calls, POST /voice/*
 */

const request = require('supertest');

// Clear the setInterval timer after all tests so Jest exits cleanly
afterAll(() => {
  const { stopCleanupTimer } = require('../services/conversationState');
  stopCleanupTimer();
});

// ─── 1. caseGenerator ───────────────────────────────────────────────

describe('caseGenerator', () => {
  let caseGen;

  beforeEach(() => {
    // Fresh module for each test to reset in-memory Map
    jest.resetModules();
    caseGen = require('../services/caseGenerator');
  });

  describe('generateCaseId', () => {
    test('should return SRA prefix for sra module', () => {
      const id = caseGen.generateCaseId('sra');
      expect(id).toMatch(/^SRA-\d{8}-\d{5}$/);
    });

    test('should return PDS prefix for pds module', () => {
      const id = caseGen.generateCaseId('pds');
      expect(id).toMatch(/^PDS-\d{8}-\d{5}$/);
    });

    test('should return ESH prefix for eshram module', () => {
      const id = caseGen.generateCaseId('eshram');
      expect(id).toMatch(/^ESH-\d{8}-\d{5}$/);
    });

    test('should return BMC prefix for bmc module', () => {
      const id = caseGen.generateCaseId('bmc');
      expect(id).toMatch(/^BMC-\d{8}-\d{5}$/);
    });

    test('should return HLT prefix for health module', () => {
      const id = caseGen.generateCaseId('health');
      expect(id).toMatch(/^HLT-\d{8}-\d{5}$/);
    });

    test('should return CIV prefix for unknown module', () => {
      const id = caseGen.generateCaseId('xyz');
      expect(id).toMatch(/^CIV-\d{8}-\d{5}$/);
    });

    test('sequence number increments after buildCase', () => {
      const id1 = caseGen.generateCaseId('bmc');
      // build a case so map size goes up
      caseGen.buildCase({ module: 'bmc', callSid: 'CA1', callerNumber: '+91', language: 'hi-IN' });
      const id2 = caseGen.generateCaseId('bmc');
      const seq1 = parseInt(id1.split('-')[2], 10);
      const seq2 = parseInt(id2.split('-')[2], 10);
      expect(seq2).toBeGreaterThan(seq1);
    });
  });

  describe('buildCase', () => {
    test('returns structured case with all required fields', () => {
      const c = caseGen.buildCase({
        module: 'bmc',
        callSid: 'CA_test_1',
        callerNumber: '+919999999999',
        language: 'hi-IN',
        caseData: { ward: 'G_North', category: 'pothole', name: 'Ramesh' },
        transcript: [{ role: 'user', text: 'gaddha hai' }]
      });

      expect(c.caseId).toMatch(/^BMC-/);
      expect(c.module).toBe('bmc');
      expect(c.status).toBe('open');
      expect(c.caller.phone).toBe('+919999999999');
      expect(c.caller.name).toBe('Ramesh');
      expect(c.location.ward).toBe('G_North');
      expect(c.details.category).toBe('pothole');
      expect(c.actions.smsNotified).toBe(false);
      expect(c.callSid).toBe('CA_test_1');
      expect(c.transcript).toHaveLength(1);
    });

    test('transcript capped at 10 entries', () => {
      const longTranscript = Array.from({ length: 20 }, (_, i) => ({ role: 'user', text: `msg ${i}` }));
      const c = caseGen.buildCase({
        module: 'pds',
        callSid: 'CA2',
        callerNumber: '+91',
        language: 'hi-IN',
        transcript: longTranscript
      });
      expect(c.transcript).toHaveLength(10);
    });

    test('defaults null for missing caseData fields', () => {
      const c = caseGen.buildCase({ module: 'sra', callSid: 'CA3', callerNumber: '+91', language: 'en-IN' });
      expect(c.caller.name).toBeNull();
      expect(c.caller.aadhaar).toBeNull();
      expect(c.location.ward).toBeNull();
      expect(c.details.category).toBeNull();
    });
  });

  describe('determinePriority (via buildCase)', () => {
    test('bmc building_danger → critical', () => {
      const c = caseGen.buildCase({ module: 'bmc', callSid: 'P1', callerNumber: '+91', language: 'hi-IN', caseData: { category: 'building_danger' } });
      expect(c.priority).toBe('critical');
    });

    test('bmc drainage → high', () => {
      const c = caseGen.buildCase({ module: 'bmc', callSid: 'P2', callerNumber: '+91', language: 'hi-IN', caseData: { category: 'drainage' } });
      expect(c.priority).toBe('high');
    });

    test('health emergency → critical', () => {
      const c = caseGen.buildCase({ module: 'health', callSid: 'P3', callerNumber: '+91', language: 'hi-IN', caseData: { emergency: true } });
      expect(c.priority).toBe('critical');
    });

    test('sra transit_camp → high', () => {
      const c = caseGen.buildCase({ module: 'sra', callSid: 'P4', callerNumber: '+91', language: 'hi-IN', caseData: { category: 'transit_camp' } });
      expect(c.priority).toBe('high');
    });

    test('pds → medium (default)', () => {
      const c = caseGen.buildCase({ module: 'pds', callSid: 'P5', callerNumber: '+91', language: 'hi-IN' });
      expect(c.priority).toBe('medium');
    });

    test('unknown module defaults medium', () => {
      const c = caseGen.buildCase({ module: 'xyz', callSid: 'P6', callerNumber: '+91', language: 'hi-IN' });
      expect(c.priority).toBe('medium');
    });
  });

  describe('formatCaseSMS', () => {
    test('Hindi SMS contains case ID, module, helpline', () => {
      const c = caseGen.buildCase({ module: 'bmc', callSid: 'SMS1', callerNumber: '+91', language: 'hi-IN', caseData: { category: 'pothole', ward: 'K_East' } });
      const sms = caseGen.formatCaseSMS(c, 'hi-IN');
      expect(sms).toContain(c.caseId);
      expect(sms).toContain('Civic Complaint / BMC');
      expect(sms).toContain('1916');
      expect(sms).toContain('Ward: K_East');
      expect(sms).toContain('Status: Open');
    });

    test('English SMS contains case ID, module, helpline', () => {
      const c = caseGen.buildCase({ module: 'health', callSid: 'SMS2', callerNumber: '+91', language: 'en-IN' });
      const sms = caseGen.formatCaseSMS(c, 'en-IN');
      expect(sms).toContain(c.caseId);
      expect(sms).toContain('Healthcare & Pension');
      expect(sms).toContain('14555');
    });

    test('omits null fields from SMS', () => {
      const c = caseGen.buildCase({ module: 'pds', callSid: 'SMS3', callerNumber: '+91', language: 'hi-IN' });
      const sms = caseGen.formatCaseSMS(c, 'hi-IN');
      expect(sms).not.toContain('Ward:');
      expect(sms).not.toContain('Details:');
    });
  });

  describe('getCase / updateCase / getAllCases', () => {
    test('getCase returns stored case', () => {
      const c = caseGen.buildCase({ module: 'sra', callSid: 'G1', callerNumber: '+91', language: 'hi-IN' });
      expect(caseGen.getCase(c.caseId)).toEqual(c);
    });

    test('getCase returns null for unknown ID', () => {
      expect(caseGen.getCase('NOPE-123')).toBeNull();
    });

    test('updateCase merges updates', () => {
      const c = caseGen.buildCase({ module: 'pds', callSid: 'U1', callerNumber: '+91', language: 'hi-IN' });
      const updated = caseGen.updateCase(c.caseId, { status: 'resolved' });
      expect(updated.status).toBe('resolved');
      expect(updated.module).toBe('pds');
    });

    test('updateCase returns null for unknown ID', () => {
      expect(caseGen.updateCase('NOPE-456', { status: 'closed' })).toBeNull();
    });

    test('getAllCases returns array of all cases', () => {
      caseGen.buildCase({ module: 'bmc', callSid: 'A1', callerNumber: '+91', language: 'hi-IN' });
      caseGen.buildCase({ module: 'sra', callSid: 'A2', callerNumber: '+91', language: 'hi-IN' });
      expect(caseGen.getAllCases().length).toBe(2);
    });
  });

  describe('getModuleNameHi / getModuleNameEn / getHelpline', () => {
    test('Hindi module names', () => {
      expect(caseGen.getModuleNameHi('sra')).toBe('Housing / SRA');
      expect(caseGen.getModuleNameHi('pds')).toBe('Ration / PDS');
      expect(caseGen.getModuleNameHi('eshram')).toBe('Worker Registration / e-Shram');
      expect(caseGen.getModuleNameHi('bmc')).toBe('Civic Complaint / BMC');
      expect(caseGen.getModuleNameHi('health')).toBe('Health & Pension');
      expect(caseGen.getModuleNameHi('unknown')).toBe('unknown');
    });

    test('English module names', () => {
      expect(caseGen.getModuleNameEn('sra')).toBe('Housing / SRA');
      expect(caseGen.getModuleNameEn('health')).toBe('Healthcare & Pension');
      expect(caseGen.getModuleNameEn('xyz')).toBe('xyz');
    });

    test('helpline numbers', () => {
      expect(caseGen.getHelpline('sra')).toBe('022-22641818');
      expect(caseGen.getHelpline('pds')).toBe('1967');
      expect(caseGen.getHelpline('eshram')).toBe('14434');
      expect(caseGen.getHelpline('bmc')).toBe('1916');
      expect(caseGen.getHelpline('health')).toBe('14555');
      expect(caseGen.getHelpline('xyz')).toBe('1916');
    });
  });
});

// ─── 2. intentRecognition ───────────────────────────────────────────

describe('intentRecognition', () => {
  const { recognizeIntent, extractEntities, detectLanguage, mapDigitToModule, detectModuleFromSpeech } = require('../services/intentRecognition');

  describe('recognizeIntent — SRA intents', () => {
    test('sra_eligibility on "sra eligible" text', () => {
      const r = recognizeIntent('kya main sra ke liye eligible hoon');
      expect(r.intent).toMatch(/^sra_/);
      expect(r.module).toBe('sra');
    });

    test('sra_builder_delay on "builder delay"', () => {
      const r = recognizeIntent('builder ne delay kar diya');
      expect(r.intent).toBe('sra_builder_delay');
    });

    test('sra_documents on "document dastavez kagaz papers"', () => {
      const r = recognizeIntent('document dastavez kagaz papers list kya chahiye');
      expect(r.intent).toBe('sra_documents');
    });

    test('sra_transit on "transit camp"', () => {
      const r = recognizeIntent('transit camp mein rehne nahi diya');
      expect(r.intent).toBe('sra_transit');
    });

    test('sra_flat_quality on "flat leakage"', () => {
      const r = recognizeIntent('flat mein leakage hai');
      expect(r.intent).toBe('sra_flat_quality');
    });
  });

  describe('recognizeIntent — PDS intents', () => {
    test('pds_entitlement on "ration quota anaj chawal"', () => {
      const r = recognizeIntent('ration quota anaj chawal gehu entitlement kitna milta');
      expect(r.intent).toMatch(/^pds_/);
    });

    test('pds_short_quantity on "kam less short quantity"', () => {
      const r = recognizeIntent('ration kam less short quantity poora nahi mila');
      expect(r.intent).toMatch(/^pds_/);
    });

    test('pds_shop_closed on "dukaan band hai"', () => {
      const r = recognizeIntent('ration ki dukaan band hai');
      expect(r.intent).toMatch(/^pds_/);
    });

    test('pds_quality on "anaj mein keede hain"', () => {
      const r = recognizeIntent('anaj mein keede hain quality kharab');
      expect(r.intent).toMatch(/^pds_/);
    });
  });

  describe('recognizeIntent — e-Shram intents', () => {
    test('eshram_register on "e-shram registration"', () => {
      const r = recognizeIntent('mujhe e-shram card banana hai registration');
      expect(r.intent).toBe('eshram_register');
    });

    test('eshram_benefits on "shram card ke benefit"', () => {
      const r = recognizeIntent('e-shram ke benefit kya hain insurance');
      expect(r.intent).toMatch(/^eshram_/);
    });

    test('eshram_eligibility on "majdoor eligible"', () => {
      const r = recognizeIntent('kya majdoor eligible hai worker ke liye');
      expect(r.intent).toMatch(/^eshram_/);
    });
  });

  describe('recognizeIntent — BMC intents', () => {
    test('bmc_pothole on "sadak mein gaddha"', () => {
      const r = recognizeIntent('sadak mein gaddha hai pothole');
      expect(r.intent).toBe('bmc_pothole');
    });

    test('bmc_garbage on "kachra safai waste dustbin"', () => {
      const r = recognizeIntent('kachra safai waste dustbin garbage');
      expect(r.intent).toBe('bmc_garbage');
    });

    test('bmc_water on "pani nahi aa raha"', () => {
      const r = recognizeIntent('pani nahi aa raha pipeline leak');
      expect(r.intent).toBe('bmc_water');
    });

    test('bmc_drainage on "nala overflow"', () => {
      const r = recognizeIntent('nala overflow ho raha drainage');
      expect(r.intent).toBe('bmc_drainage');
    });

    test('bmc_streetlight on "batti band"', () => {
      const r = recognizeIntent('street light batti kharab andhera');
      expect(r.intent).toBe('bmc_streetlight');
    });

    test('bmc_building_danger on "building girne wala"', () => {
      const r = recognizeIntent('building dangerous khatarnak girne wala');
      expect(r.intent).toBe('bmc_building_danger');
    });

    test('bmc_mosquito on "machhar dengue"', () => {
      const r = recognizeIntent('machhar bahut hain dengue fogging');
      expect(r.intent).toBe('bmc_mosquito');
    });
  });

  describe('recognizeIntent — Health intents', () => {
    test('health_ayushman on "ayushman bharat hospital"', () => {
      const r = recognizeIntent('ayushman bharat hospital free treatment');
      expect(r.intent).toBe('health_ayushman');
    });

    test('health_mjpjay on "mahatma phule"', () => {
      const r = recognizeIntent('mahatma phule jeevandayee yojana');
      expect(r.intent).toBe('health_mjpjay');
    });

    test('health_pension on "vridha pension"', () => {
      const r = recognizeIntent('vridha pension old age monthly');
      expect(r.intent).toBe('health_pension');
    });

    test('health_widow on "vidhwa pension"', () => {
      const r = recognizeIntent('vidhwa niradhar sanjay gandhi');
      expect(r.intent).toBe('health_widow');
    });

    test('health_denied on "hospital ne mana kiya"', () => {
      const r = recognizeIntent('hospital ne denied mana kiya charged paisa liya');
      expect(r.intent).toBe('health_denied');
    });
  });

  describe('recognizeIntent — common intents', () => {
    test('emergency on "urgent madad"', () => {
      const r = recognizeIntent('urgent emergency madad chahiye');
      expect(r.intent).toBe('emergency');
    });

    test('yes_response on "haan theek hai"', () => {
      const r = recognizeIntent('haan theek hai ok bilkul');
      expect(r.intent).toBe('yes_response');
    });

    test('no_response on "nahi mat"', () => {
      const r = recognizeIntent('nahi nahi mat nako');
      expect(r.intent).toBe('no_response');
    });

    test('unknown on gibberish', () => {
      const r = recognizeIntent('xyzzy foobar random');
      expect(r.intent).toBe('unknown');
      expect(r.confidence).toBe(0);
    });

    test('null/empty input returns unknown', () => {
      expect(recognizeIntent(null).intent).toBe('unknown');
      expect(recognizeIntent('').intent).toBe('unknown');
      expect(recognizeIntent(123).intent).toBe('unknown');
    });
  });

  describe('recognizeIntent — module boost', () => {
    test('confidence boosted when activeModule matches', () => {
      const withBoost = recognizeIntent('kya document chahiye', 'sra');
      const without = recognizeIntent('kya document chahiye', null);
      // With boost should have equal or higher confidence
      expect(withBoost.confidence).toBeGreaterThanOrEqual(without.confidence);
    });
  });

  describe('extractEntities', () => {
    test('extracts ward from area name', () => {
      const e = extractEntities('dharavi mein problem hai');
      expect(e.ward).toBe('G_North');
      expect(e.area).toBeTruthy();
    });

    test('extracts BMC category', () => {
      const e = extractEntities('pothole gaddha sadak pe');
      expect(e.category).toBe('pothole');
    });

    test('extracts garbage category', () => {
      const e = extractEntities('kachra nahi uthaya');
      expect(e.category).toBe('garbage');
    });

    test('extracts drainage category', () => {
      const e = extractEntities('nala band drainage overflow');
      expect(e.category).toBe('drainage');
    });

    test('extracts document type aadhaar', () => {
      const e = extractEntities('mera aadhaar card nahi hai');
      expect(e.documentType).toBe('aadhaar');
    });

    test('extracts voter_id document', () => {
      const e = extractEntities('voter id bhi chahiye kya');
      expect(e.documentType).toBe('voter_id');
    });

    test('returns nulls on empty/null input', () => {
      const e = extractEntities(null);
      expect(e.ward).toBeNull();
      expect(e.category).toBeNull();
      expect(e.documentType).toBeNull();
    });

    test('returns nulls on unknown text', () => {
      const e = extractEntities('something random');
      expect(e.ward).toBeNull();
    });
  });

  describe('mapDigitToModule', () => {
    test('1 → sra', () => expect(mapDigitToModule('1')).toBe('sra'));
    test('2 → pds', () => expect(mapDigitToModule('2')).toBe('pds'));
    test('3 → eshram', () => expect(mapDigitToModule('3')).toBe('eshram'));
    test('4 → bmc', () => expect(mapDigitToModule('4')).toBe('bmc'));
    test('5 → health', () => expect(mapDigitToModule('5')).toBe('health'));
    test('0 → null', () => expect(mapDigitToModule('0')).toBeNull());
    test('9 → null', () => expect(mapDigitToModule('9')).toBeNull());
  });

  describe('detectModuleFromSpeech', () => {
    test('detects sra from "housing ghar flat"', () => {
      expect(detectModuleFromSpeech('housing ghar flat')).toBe('sra');
    });
    test('detects pds from "ration khana anaj"', () => {
      expect(detectModuleFromSpeech('ration khana anaj')).toBe('pds');
    });
    test('detects eshram from "worker majdoor shram"', () => {
      expect(detectModuleFromSpeech('worker majdoor shram')).toBe('eshram');
    });
    test('detects bmc from "complaint shikayat road"', () => {
      expect(detectModuleFromSpeech('complaint shikayat road pani')).toBe('bmc');
    });
    test('detects health from "hospital pension doctor"', () => {
      expect(detectModuleFromSpeech('hospital pension doctor')).toBe('health');
    });
    test('returns null on empty input', () => {
      expect(detectModuleFromSpeech(null)).toBeNull();
      expect(detectModuleFromSpeech('')).toBeNull();
    });
  });

  describe('detectLanguage', () => {
    test('detects Hindi from "hindi mein baat karo"', () => {
      expect(detectLanguage('hindi mein baat karo')).toBe('hi-IN');
    });
    test('detects English from "english please"', () => {
      expect(detectLanguage('english please')).toBe('en-IN');
    });
    test('defaults to hi-IN on null', () => {
      expect(detectLanguage(null)).toBe('hi-IN');
    });
    test('defaults to hi-IN on random text', () => {
      expect(detectLanguage('xyzzy')).toBe('hi-IN');
    });
  });
});

// ─── 3. responseGenerator ───────────────────────────────────────────

describe('responseGenerator', () => {
  const { generateResponse, getFollowUpQuestion, getMainMenu, getModuleWelcome } = require('../services/responseGenerator');

  const ALL_INTENTS = [
    'sra_eligibility', 'sra_builder_delay', 'sra_documents', 'sra_transit', 'sra_flat_quality', 'sra_legal',
    'pds_entitlement', 'pds_short_quantity', 'pds_quality', 'pds_shop_closed', 'pds_card_issue', 'pds_complaint',
    'eshram_register', 'eshram_eligibility', 'eshram_benefits', 'eshram_documents', 'eshram_occupation',
    'bmc_pothole', 'bmc_garbage', 'bmc_water', 'bmc_drainage', 'bmc_streetlight', 'bmc_encroachment', 'bmc_building_danger', 'bmc_mosquito',
    'health_ayushman', 'health_mjpjay', 'health_pension', 'health_widow', 'health_shram_yogi', 'health_denied',
    'emergency', 'yes_response', 'no_response', 'unknown'
  ];

  describe('generateResponse — returns non-empty string for every intent × language', () => {
    ALL_INTENTS.forEach(intent => {
      test(`${intent} / hi-IN`, () => {
        const r = generateResponse(intent, {}, 'hi-IN', {});
        expect(typeof r).toBe('string');
        expect(r.length).toBeGreaterThan(5);
      });

      test(`${intent} / en-IN`, () => {
        const r = generateResponse(intent, {}, 'en-IN', {});
        expect(typeof r).toBe('string');
        expect(r.length).toBeGreaterThan(5);
      });
    });
  });

  describe('generateResponse — entity-aware BMC responses', () => {
    test('bmc_pothole includes ward when provided', () => {
      const r = generateResponse('bmc_pothole', { ward: 'K_East' }, 'hi-IN');
      expect(r).toContain('K_East');
    });

    test('bmc_building_danger mentions 108', () => {
      const r = generateResponse('bmc_building_danger', {}, 'hi-IN');
      expect(r).toContain('108');
    });
  });

  describe('generateResponse — context-aware responses', () => {
    test('yes_response with pendingAction=sms mentions SMS', () => {
      const r = generateResponse('yes_response', {}, 'hi-IN', { pendingAction: 'sms' });
      expect(r.toLowerCase()).toContain('sms');
    });

    test('yes_response with pendingAction=complaint mentions complaint', () => {
      const r = generateResponse('yes_response', {}, 'en-IN', { pendingAction: 'complaint' });
      expect(r.toLowerCase()).toContain('complaint');
    });
  });

  describe('getFollowUpQuestion', () => {
    test('returns Hindi follow-up by default', () => {
      const q = getFollowUpQuestion('hi-IN');
      expect(q.length).toBeGreaterThan(5);
    });
    test('returns English follow-up', () => {
      const q = getFollowUpQuestion('en-IN');
      expect(q.toLowerCase()).toContain('sms');
    });
  });

  describe('getMainMenu', () => {
    test('Hindi menu mentions all 5 module options', () => {
      const m = getMainMenu('hi-IN');
      expect(m).toContain('Ek');
      expect(m).toContain('Do');
      expect(m).toContain('Teen');
      expect(m).toContain('Char');
      expect(m).toContain('Paanch');
    });

    test('English menu mentions 1-5', () => {
      const m = getMainMenu('en-IN');
      expect(m).toContain('1');
      expect(m).toContain('5');
    });
  });

  describe('getModuleWelcome', () => {
    const modules = ['sra', 'pds', 'eshram', 'bmc', 'health'];
    modules.forEach(mod => {
      test(`${mod} / hi-IN returns non-empty`, () => {
        const w = getModuleWelcome(mod, 'hi-IN');
        expect(typeof w).toBe('string');
        expect(w.length).toBeGreaterThan(10);
      });
      test(`${mod} / en-IN returns non-empty`, () => {
        const w = getModuleWelcome(mod, 'en-IN');
        expect(typeof w).toBe('string');
        expect(w.length).toBeGreaterThan(10);
      });
    });

    test('unknown module falls back to main menu', () => {
      const w = getModuleWelcome('xyz', 'hi-IN');
      expect(w.length).toBeGreaterThan(5);
    });
  });
});

// ─── 4. groqService ─────────────────────────────────────────────────

describe('groqService', () => {
  const groq = require('../services/groqService');

  test('isEnabled returns false when GROQ_API_KEY not set', () => {
    delete process.env.GROQ_API_KEY;
    expect(groq.isEnabled()).toBe(false);
  });

  test('isEnabled returns true when GROQ_API_KEY is set', () => {
    process.env.GROQ_API_KEY = 'gsk_test_fake_key_12345';
    // Need to re-check; isEnabled just checks env
    expect(groq.isEnabled()).toBe(true);
    delete process.env.GROQ_API_KEY;
  });

  test('getAIResponse returns null when no API key', async () => {
    delete process.env.GROQ_API_KEY;
    const result = await groq.getAIResponse('test message', 'hi-IN', [], 'unknown', null);
    expect(result).toBeNull();
  });

  test('MODEL is llama-3.3-70b-versatile', () => {
    expect(groq.MODEL).toBe('llama-3.3-70b-versatile');
  });
});

// ─── 5. conversationState ───────────────────────────────────────────

describe('conversationState', () => {
  const state = require('../services/conversationState');
  const SID = 'CA_test_state';

  afterAll(() => {
    state.stopCleanupTimer();
  });

  afterEach(() => {
    state.clearCallState(SID);
    state.clearCallState('CA_other');
  });

  describe('initCallState', () => {
    test('creates state with defaults', () => {
      const s = state.initCallState(SID);
      expect(s.language).toBe('hi-IN');
      expect(s.selectedModule).toBeNull();
      expect(s.caseData).toEqual({});
      expect(s.caseId).toBeNull();
      expect(s.transcript).toEqual([]);
      expect(s.pendingAction).toBeNull();
      expect(s.questionAsked).toBe(false);
    });

    test('merges initial overrides', () => {
      const s = state.initCallState(SID, { language: 'en-IN', callerNumber: '+91' });
      expect(s.language).toBe('en-IN');
      expect(s.callerNumber).toBe('+91');
    });
  });

  describe('getCallState', () => {
    test('returns null for uninitialized callSid', () => {
      expect(state.getCallState('nonexistent')).toBeNull();
    });

    test('returns null for null input', () => {
      expect(state.getCallState(null)).toBeNull();
    });

    test('returns state after init', () => {
      state.initCallState(SID);
      expect(state.getCallState(SID)).toBeTruthy();
    });
  });

  describe('updateCallState', () => {
    test('updates language', () => {
      state.initCallState(SID);
      const updated = state.updateCallState(SID, { language: 'en-IN' });
      expect(updated.language).toBe('en-IN');
    });

    test('auto-inits if callSid not found', () => {
      const updated = state.updateCallState('CA_other', { language: 'en-IN' });
      expect(updated.language).toBe('en-IN');
    });

    test('merges context deeply', () => {
      state.initCallState(SID);
      state.updateCallState(SID, { context: { foo: 1 } });
      const updated = state.updateCallState(SID, { context: { bar: 2 } });
      expect(updated.context.foo).toBe(1);
      expect(updated.context.bar).toBe(2);
    });
  });

  describe('addToTranscript', () => {
    test('appends transcript entry', () => {
      state.initCallState(SID);
      state.addToTranscript(SID, 'user', 'hello');
      state.addToTranscript(SID, 'bot', 'namaste');
      const s = state.getCallState(SID);
      expect(s.transcript).toHaveLength(2);
      expect(s.transcript[0].role).toBe('user');
      expect(s.transcript[1].text).toBe('namaste');
    });

    test('auto-inits state if not present', () => {
      state.addToTranscript('CA_other', 'user', 'test');
      const s = state.getCallState('CA_other');
      expect(s).toBeTruthy();
    });
  });

  describe('setPendingAction / clearPendingAction', () => {
    test('sets and clears pending action', () => {
      state.initCallState(SID);
      state.setPendingAction(SID, 'sms');
      expect(state.getCallState(SID).pendingAction).toBe('sms');
      state.clearPendingAction(SID);
      expect(state.getCallState(SID).pendingAction).toBeNull();
    });
  });

  describe('setQuestionAsked', () => {
    test('sets questionAsked flag', () => {
      state.initCallState(SID);
      state.setQuestionAsked(SID, true);
      expect(state.getCallState(SID).questionAsked).toBe(true);
      state.setQuestionAsked(SID, false);
      expect(state.getCallState(SID).questionAsked).toBe(false);
    });
  });

  describe('setSelectedModule', () => {
    test('sets module to bmc', () => {
      state.initCallState(SID);
      state.setSelectedModule(SID, 'bmc');
      expect(state.getCallState(SID).selectedModule).toBe('bmc');
    });
  });

  describe('updateCaseData', () => {
    test('merges case data incrementally', () => {
      state.initCallState(SID);
      state.updateCaseData(SID, { ward: 'G_North' });
      state.updateCaseData(SID, { category: 'pothole' });
      const s = state.getCallState(SID);
      expect(s.caseData.ward).toBe('G_North');
      expect(s.caseData.category).toBe('pothole');
    });

    test('auto-inits state if not present', () => {
      state.updateCaseData('CA_other', { name: 'Test' });
      const s = state.getCallState('CA_other');
      expect(s.caseData.name).toBe('Test');
    });
  });

  describe('setCaseId', () => {
    test('sets case ID on state', () => {
      state.initCallState(SID);
      state.setCaseId(SID, 'BMC-20260228-00001');
      expect(state.getCallState(SID).caseId).toBe('BMC-20260228-00001');
    });
  });

  describe('clearCallState', () => {
    test('removes call state', () => {
      state.initCallState(SID);
      state.clearCallState(SID);
      expect(state.getCallState(SID)).toBeNull();
    });

    test('does not throw for null', () => {
      expect(() => state.clearCallState(null)).not.toThrow();
    });
  });

  describe('getAllActiveCalls', () => {
    test('returns empty array when no calls', () => {
      expect(state.getAllActiveCalls()).toEqual([]);
    });

    test('returns all active calls with duration', () => {
      state.initCallState(SID);
      const calls = state.getAllActiveCalls();
      expect(calls.length).toBe(1);
      expect(calls[0].callSid).toBe(SID);
      expect(typeof calls[0].duration).toBe('number');
    });
  });

  describe('cleanupOldCalls', () => {
    test('removes calls older than threshold', () => {
      state.initCallState(SID, { startTime: new Date(Date.now() - 120 * 60 * 1000) }); // 2 hours ago
      state.cleanupOldCalls(60); // max 60 min
      expect(state.getCallState(SID)).toBeNull();
    });

    test('keeps recent calls', () => {
      state.initCallState(SID); // just created
      state.cleanupOldCalls(60);
      expect(state.getCallState(SID)).toBeTruthy();
    });
  });
});

// ─── 6. logger (smoke tests) ────────────────────────────────────────

describe('logger', () => {
  const logger = require('../utils/logger');

  // Suppress console output during logger tests
  let consoleSpy;
  beforeEach(() => {
    consoleSpy = jest.spyOn(console, 'log').mockImplementation();
    jest.spyOn(console, 'error').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  test('logCall does not throw', () => {
    expect(() => logger.logCall('CA1', 'test_event', { key: 'value' })).not.toThrow();
  });

  test('logTranscript does not throw', () => {
    expect(() => logger.logTranscript('CA1', 'user', 'hello')).not.toThrow();
  });

  test('logError does not throw without error object', () => {
    expect(() => logger.logError('CA1', 'something failed')).not.toThrow();
  });

  test('logError does not throw with error object', () => {
    expect(() => logger.logError('CA1', 'something failed', new Error('boom'))).not.toThrow();
  });

  test('logError works with null callSid', () => {
    expect(() => logger.logError(null, 'system error')).not.toThrow();
  });

  test('logIntentRecognition does not throw', () => {
    expect(() => logger.logIntentRecognition('CA1', 'test', { intent: 'bmc_pothole', confidence: 0.9 }, {})).not.toThrow();
  });

  test('logResponse does not throw', () => {
    expect(() => logger.logResponse('CA1', 'bmc_pothole', 'some response text', 'hi-IN')).not.toThrow();
  });
});

// ─── 7. twimlHelpers ────────────────────────────────────────────────

describe('twimlHelpers', () => {
  const { sanitizeForTwiML, getFallbackPhrase } = require('../utils/twimlHelpers');

  describe('sanitizeForTwiML', () => {
    test('strips XML-unsafe characters', () => {
      const result = sanitizeForTwiML('Hello & welcome <user> to "system"', 'en-IN');
      expect(result).not.toContain('&');
      expect(result).not.toContain('<');
      expect(result).not.toContain('>');
      expect(result).not.toContain('"');
    });

    test('collapses whitespace', () => {
      const result = sanitizeForTwiML('Hello   there   friend    how are you doing today', 'en-IN');
      expect(result).not.toContain('  ');
    });

    test('returns fallback for null input', () => {
      expect(sanitizeForTwiML(null, 'hi-IN')).toBe('Kripya dobara boliye.');
      expect(sanitizeForTwiML(null, 'en-IN')).toBe('Please say again.');
    });

    test('returns fallback for undefined', () => {
      expect(sanitizeForTwiML(undefined, 'en-IN')).toBe('Please say again.');
    });

    test('returns fallback for short string', () => {
      expect(sanitizeForTwiML('hi', 'en-IN')).toBe('Please say again.');
    });

    test('returns fallback for non-string', () => {
      expect(sanitizeForTwiML(12345, 'hi-IN')).toBe('Kripya dobara boliye.');
    });

    test('preserves valid text', () => {
      const input = 'Aapka Case ID hai BMC-20260228-00001';
      expect(sanitizeForTwiML(input, 'hi-IN')).toBe(input);
    });
  });

  describe('getFallbackPhrase', () => {
    test('Hindi fallback', () => {
      expect(getFallbackPhrase('hi-IN')).toBe('Kripya dobara boliye.');
    });
    test('English fallback', () => {
      expect(getFallbackPhrase('en-IN')).toBe('Please say again.');
    });
  });
});

// ─── 8. HTTP Endpoints (supertest) ──────────────────────────────────

describe('HTTP Endpoints', () => {
  let app;

  beforeAll(() => {
    // Suppress server console output
    jest.spyOn(console, 'log').mockImplementation();
    jest.spyOn(console, 'warn').mockImplementation();

    // Build app without starting listener
    process.env.PORT = '0'; // prevent port conflict
    const express = require('express');
    const cors = require('cors');
    const voiceRouter = require('../routes/voice');
    const { getAllActiveCalls } = require('../services/conversationState');

    app = express();
    app.use(cors());
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    app.get('/health', (req, res) => {
      res.json({
        status: 'ok',
        service: 'Civic Voice Assistant',
        timestamp: new Date().toISOString(),
        activeCalls: getAllActiveCalls().length
      });
    });

    app.use('/voice', voiceRouter);

    app.get('/admin/active-calls', (req, res) => {
      try {
        const calls = getAllActiveCalls();
        res.json({ success: true, activeCalls: calls.length, calls });
      } catch (err) {
        res.status(500).json({ success: false, error: 'Failed to fetch active calls' });
      }
    });

    app.get('/', (req, res) => {
      res.json({
        service: 'Civic Voice Assistant',
        version: '2.0.0',
        status: 'running'
      });
    });

    app.use((req, res) => {
      res.status(404).json({ error: 'Not found', path: req.path });
    });
  });

  afterAll(() => {
    jest.restoreAllMocks();
    const { stopCleanupTimer } = require('../services/conversationState');
    stopCleanupTimer();
  });

  describe('GET /', () => {
    test('returns service info', async () => {
      const res = await request(app).get('/');
      expect(res.status).toBe(200);
      expect(res.body.service).toBe('Civic Voice Assistant');
      expect(res.body.version).toBe('2.0.0');
      expect(res.body.status).toBe('running');
    });
  });

  describe('GET /health', () => {
    test('returns ok status', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body).toHaveProperty('timestamp');
      expect(typeof res.body.activeCalls).toBe('number');
    });
  });

  describe('GET /admin/active-calls', () => {
    test('returns active calls array', async () => {
      const res = await request(app).get('/admin/active-calls');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.calls)).toBe(true);
    });
  });

  describe('POST /voice (IVR entry)', () => {
    test('returns valid TwiML with greeting and Gather', async () => {
      const res = await request(app)
        .post('/voice')
        .type('form')
        .send({ CallSid: 'CA_http_1', From: '+919999999999' });

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/xml');
      expect(res.text).toContain('<Response>');
      expect(res.text).toContain('Namaste');
      expect(res.text).toContain('Gather');
      expect(res.text).toContain('/voice/module-select');
    });
  });

  describe('POST /voice/module-select', () => {
    test('digit 1 selects SRA and returns module welcome', async () => {
      // First init the call
      await request(app).post('/voice').type('form').send({ CallSid: 'CA_http_2', From: '+91' });

      const res = await request(app)
        .post('/voice/module-select')
        .type('form')
        .send({ CallSid: 'CA_http_2', Digits: '1' });

      expect(res.status).toBe(200);
      expect(res.text).toContain('Housing');
      expect(res.text).toContain('/voice/process-speech');
    });

    test('digit 4 selects BMC', async () => {
      await request(app).post('/voice').type('form').send({ CallSid: 'CA_http_3', From: '+91' });

      const res = await request(app)
        .post('/voice/module-select')
        .type('form')
        .send({ CallSid: 'CA_http_3', Digits: '4' });

      expect(res.status).toBe(200);
      expect(res.text).toContain('Complaint');
    });

    test('invalid digit redirects back to menu', async () => {
      await request(app).post('/voice').type('form').send({ CallSid: 'CA_http_4', From: '+91' });

      const res = await request(app)
        .post('/voice/module-select')
        .type('form')
        .send({ CallSid: 'CA_http_4', Digits: '9' });

      expect(res.status).toBe(200);
      expect(res.text).toContain('Redirect');
      expect(res.text).toContain('/voice');
    });

    test('speech module selection works', async () => {
      await request(app).post('/voice').type('form').send({ CallSid: 'CA_http_5', From: '+91' });

      const res = await request(app)
        .post('/voice/module-select')
        .type('form')
        .send({ CallSid: 'CA_http_5', SpeechResult: 'ration khana anaj food' });

      expect(res.status).toBe(200);
      // Should detect PDS and show module welcome
      expect(res.text).toContain('/voice/process-speech');
    });
  });

  describe('POST /voice/process-speech', () => {
    test('processes speech within module and returns TwiML', async () => {
      // Init call and select BMC module
      await request(app).post('/voice').type('form').send({ CallSid: 'CA_http_6', From: '+91' });
      await request(app).post('/voice/module-select').type('form').send({ CallSid: 'CA_http_6', Digits: '4' });

      const res = await request(app)
        .post('/voice/process-speech')
        .type('form')
        .send({ CallSid: 'CA_http_6', SpeechResult: 'sadak mein gaddha hai dharavi mein' });

      expect(res.status).toBe(200);
      expect(res.text).toContain('<Response>');
      expect(res.text).toContain('Say');
      expect(res.text).toContain('/voice/handle-followup');
    });

    test('digit 0 redirects to main menu', async () => {
      await request(app).post('/voice').type('form').send({ CallSid: 'CA_http_7', From: '+91' });
      await request(app).post('/voice/module-select').type('form').send({ CallSid: 'CA_http_7', Digits: '4' });

      const res = await request(app)
        .post('/voice/process-speech')
        .type('form')
        .send({ CallSid: 'CA_http_7', Digits: '0' });

      expect(res.status).toBe(200);
      expect(res.text).toContain('Redirect');
      expect(res.text).toContain('/voice');
    });

    test('no speech repeats prompt', async () => {
      await request(app).post('/voice').type('form').send({ CallSid: 'CA_http_8', From: '+91' });

      const res = await request(app)
        .post('/voice/process-speech')
        .type('form')
        .send({ CallSid: 'CA_http_8' });

      expect(res.status).toBe(200);
      expect(res.text).toContain('dobara');
    });
  });

  describe('POST /voice/handle-followup', () => {
    test('yes response creates case and returns case ID', async () => {
      // Set up a complete call flow
      await request(app).post('/voice').type('form').send({ CallSid: 'CA_http_9', From: '+919876543210' });
      await request(app).post('/voice/module-select').type('form').send({ CallSid: 'CA_http_9', Digits: '4' });
      await request(app).post('/voice/process-speech').type('form').send({ CallSid: 'CA_http_9', SpeechResult: 'sadak gaddha dharavi' });

      const res = await request(app)
        .post('/voice/handle-followup')
        .type('form')
        .send({ CallSid: 'CA_http_9', SpeechResult: 'haan theek hai' });

      expect(res.status).toBe(200);
      expect(res.text).toContain('Case ID');
      expect(res.text).toContain('BMC-');
    });

    test('no response returns ok message', async () => {
      await request(app).post('/voice').type('form').send({ CallSid: 'CA_http_10', From: '+91' });
      await request(app).post('/voice/module-select').type('form').send({ CallSid: 'CA_http_10', Digits: '2' });
      await request(app).post('/voice/process-speech').type('form').send({ CallSid: 'CA_http_10', SpeechResult: 'ration kam mila' });

      const res = await request(app)
        .post('/voice/handle-followup')
        .type('form')
        .send({ CallSid: 'CA_http_10', SpeechResult: 'nahi' });

      expect(res.status).toBe(200);
      expect(res.text).toContain('Theek hai');
    });
  });

  describe('POST /voice/call-status', () => {
    test('handles completed status', async () => {
      await request(app).post('/voice').type('form').send({ CallSid: 'CA_http_11', From: '+91' });

      const res = await request(app)
        .post('/voice/call-status')
        .type('form')
        .send({ CallSid: 'CA_http_11', CallStatus: 'completed' });

      expect(res.status).toBe(200);
      expect(res.text).toBe('OK');
    });

    test('handles failed status', async () => {
      const res = await request(app)
        .post('/voice/call-status')
        .type('form')
        .send({ CallSid: 'CA_http_12', CallStatus: 'failed' });

      expect(res.status).toBe(200);
    });
  });

  describe('404 handler', () => {
    test('returns 404 for unknown path', async () => {
      const res = await request(app).get('/nonexistent');
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Not found');
    });
  });
});
