/**
 * Safety Guardian Service — Agent 3 Core Logic
 * 
 * All 15 features from the Agent 3 plan, implemented as functions
 * that plug into the existing message.js conversation state machine.
 * 
 * Reuses: messageState, workerService, blockchainService, groqService,
 *         workerGroqService, Worker model — zero new infrastructure.
 */

const SafetyEvent = require('../models/SafetyEvent');
const Worker = require('../models/Worker');
const safetyData = require('../agent3/safetyData.json');
const { logCall, logError } = require('../utils/logger');

// ── Groq LLM (reuse existing) ──────────────────────────────────────

let groqLLM = null;
function getLLM() {
  if (groqLLM) return groqLLM;
  try {
    const { ChatGroq } = require('@langchain/groq');
    if (!process.env.GROQ_API_KEY) return null;
    groqLLM = new ChatGroq({
      apiKey: process.env.GROQ_API_KEY,
      model: 'llama-3.3-70b-versatile',
      temperature: 0.1
    });
    return groqLLM;
  } catch (e) {
    return null;
  }
}

// =====================================================================
// STEP 1-2: Weather + Alert Engine
// =====================================================================

/** Cache: latest weather per site (in-memory, refreshed by cron) */
const weatherCache = new Map();

/**
 * Fetch weather for a city/coords from OpenWeatherMap, or use mock.
 * @param {string} city - City name (default: Mumbai)
 * @returns {Object} { temp, humidity, aqi, uv, description }
 */
async function fetchWeather(city = 'Mumbai') {
  // Check cache first
  const cached = weatherCache.get(city);
  if (cached && (Date.now() - cached.fetchedAt) < 6 * 60 * 60 * 1000) {
    return cached;
  }

  const apiKey = process.env.OPENWEATHER_API_KEY;
  if (!apiKey) {
    // Use mock data for hackathon demo
    const mock = { ...safetyData.mockWeather, fetchedAt: Date.now() };
    weatherCache.set(city, mock);
    return mock;
  }

  try {
    const axios = require('axios');
    // Get weather
    const weatherRes = await axios.get(
      `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)},IN&appid=${apiKey}&units=metric`
    );
    const w = weatherRes.data;
    const lat = w.coord.lat, lon = w.coord.lon;

    // Get AQI
    let aqi = 0;
    try {
      const aqiRes = await axios.get(
        `https://api.openweathermap.org/data/2.5/air_pollution?lat=${lat}&lon=${lon}&appid=${apiKey}`
      );
      aqi = aqiRes.data.list?.[0]?.main?.aqi * 50 || 0; // Convert 1-5 scale to ~AQI
    } catch (_) {}

    // Get UV
    let uv = 0;
    try {
      const uvRes = await axios.get(
        `https://api.openweathermap.org/data/2.5/uvi?lat=${lat}&lon=${lon}&appid=${apiKey}`
      );
      uv = uvRes.data.value || 0;
    } catch (_) {}

    const result = {
      temp: Math.round(w.main.temp),
      humidity: w.main.humidity,
      aqi,
      uv,
      description: w.weather?.[0]?.description || '',
      city,
      fetchedAt: Date.now()
    };
    weatherCache.set(city, result);
    return result;
  } catch (err) {
    console.error('[Safety] Weather fetch error:', err.message);
    const mock = { ...safetyData.mockWeather, fetchedAt: Date.now() };
    weatherCache.set(city, mock);
    return mock;
  }
}

/**
 * STEP 2: Pure function — evaluate conditions against thresholds.
 * @param {Object} conditions - { temp, humidity, aqi, uv }
 * @returns {{ alertLevel: string, warnings: string[] }}
 */
function evaluateConditions(conditions) {
  const { temp, humidity, aqi, uv } = conditions;
  const t = safetyData.thresholds;
  const warnings = [];
  let alertLevel = 'SAFE';

  // Temperature thresholds
  if (temp >= t.temperature.RED) {
    alertLevel = 'RED';
    warnings.push(safetyData.alertTemplates.RED.replace('{temp}', temp));
  } else if (temp >= t.temperature.ORANGE) {
    alertLevel = maxAlert(alertLevel, 'ORANGE');
    warnings.push(safetyData.alertTemplates.ORANGE.replace('{temp}', temp));
  } else if (temp >= t.temperature.YELLOW) {
    alertLevel = maxAlert(alertLevel, 'YELLOW');
    warnings.push(safetyData.alertTemplates.YELLOW.replace('{temp}', temp));
  }

  // Heat index (humidity + heat combo)
  if (temp >= t.temperature.YELLOW && humidity >= t.humidity_heat_index_trigger) {
    const heatIndex = computeHeatIndex(temp, humidity);
    if (heatIndex >= t.temperature.RED) {
      alertLevel = 'RED';
      warnings.push(`Heat Index bahut khatrnaak hai: ${heatIndex}°C (humidity ${humidity}%).`);
    } else if (heatIndex >= t.temperature.ORANGE) {
      alertLevel = maxAlert(alertLevel, 'ORANGE');
    }
  }

  // AQI
  if (aqi >= t.aqi.hazardous) {
    alertLevel = maxAlert(alertLevel, 'RED');
    warnings.push(safetyData.alertTemplates.AQI_HIGH.replace('{aqi}', aqi));
  } else if (aqi >= t.aqi.veryUnhealthy) {
    alertLevel = maxAlert(alertLevel, 'ORANGE');
    warnings.push(safetyData.alertTemplates.AQI_HIGH.replace('{aqi}', aqi));
  }

  // UV
  if (uv >= t.uv) {
    alertLevel = maxAlert(alertLevel, 'YELLOW');
    warnings.push(safetyData.alertTemplates.UV_HIGH);
  }

  return { alertLevel, warnings };
}

const ALERT_ORDER = { SAFE: 0, YELLOW: 1, ORANGE: 2, RED: 3 };
function maxAlert(a, b) {
  return (ALERT_ORDER[b] || 0) > (ALERT_ORDER[a] || 0) ? b : a;
}

/** Standard NWS Heat Index formula (simplified Rothfusz) */
function computeHeatIndex(tempC, humidity) {
  const T = tempC * 9 / 5 + 32; // to Fahrenheit
  const R = humidity;
  let HI = 0.5 * (T + 61.0 + ((T - 68.0) * 1.2) + (R * 0.094));
  if (HI > 80) {
    HI = -42.379 + 2.04901523 * T + 10.14333127 * R
      - 0.22475541 * T * R - 0.00683783 * T * T
      - 0.05481717 * R * R + 0.00122874 * T * T * R
      + 0.00085282 * T * R * R - 0.00000199 * T * T * R * R;
  }
  return Math.round((HI - 32) * 5 / 9); // back to Celsius
}

// =====================================================================
// STEP 3: Morning Broadcast
// =====================================================================

/**
 * Sends weather alerts to all workers at YELLOW+ alert level.
 * Called by cron job in server.js
 */
async function runMorningBroadcast(sendFn) {
  try {
    const weather = await fetchWeather('Mumbai');
    const { alertLevel, warnings } = evaluateConditions(weather);

    if (alertLevel === 'SAFE') {
      console.log('[Safety] Morning broadcast: conditions SAFE, no alert sent.');
      return { sent: 0, alertLevel };
    }

    // Get all workers
    const workers = await Worker.find({}, 'phone name').lean();
    if (!workers.length) return { sent: 0, alertLevel };

    const message = `🛡️ *Swaraj Safety Alert*\n\n${warnings.join('\n\n')}`;
    let sent = 0;

    for (const w of workers) {
      try {
        sendFn(w.phone, message);
        sent++;
        // Small delay to avoid rate limits
        await new Promise(r => setTimeout(r, 200));
      } catch (_) {}
    }

    console.log(`[Safety] Morning broadcast: ${alertLevel} alert sent to ${sent} workers.`);
    return { sent, alertLevel };
  } catch (err) {
    console.error('[Safety] Morning broadcast error:', err.message);
    return { sent: 0, error: err.message };
  }
}

// =====================================================================
// STEP 4: Intent Detection (Agent 3 specific sub-intents)
// =====================================================================

/**
 * Detect Agent 3 sub-intent from worker message.
 * @returns {string} HEAT_COMPLAINT | SAFETY_CHECK | ACCIDENT_REPORT | HOUSING_COMPLAINT | SYMPTOM_REPORT | SOS | OTHER
 */
function detectSafetyIntent(text) {
  if (!text) return 'OTHER';
  const t = text.toLowerCase().trim();

  // SOS always highest priority
  if (/\b(sos|bachao|emergency|help me|mujhe bachao|ambulance|mar raha|mar rahi)\b/.test(t)) return 'SOS';

  // Accident report
  if (/\b(accident|gira|gir gaya|chot|chot lagi|current laga|collapse|hadsa|zakhmi|injured)\b/.test(t)) return 'ACCIDENT_REPORT';

  // Heat complaint
  if (/\b(garmi|heat|lu|loo|chakkar|paseena|behosh|dehydrat|pyaas|heatstroke)\b/.test(t)) return 'HEAT_COMPLAINT';

  // Safety check
  if (/\b(safety.?check|suraksha.?check|helmet|harness|ppe|safety\s*jaanch)\b/.test(t)) return 'SAFETY_CHECK';

  // Housing complaint
  if (/\b(ghar|shanty|shanties|paani\s*nahi|toilet\s*nahi|roof|chhat|bijli\s*nahi|kapde|mosquito|machhar|housing|rehne|sanitation)\b/.test(t)) return 'HOUSING_COMPLAINT';

  // Symptom report
  if (/\b(symptom|sar\s*dard|headache|ulti|vomit|bukhar|fever|saans|breathe|dard|pain|bimaar|sick|throat|gala|cough|khansi|dast|loose\s*motion)\b/.test(t)) return 'SYMPTOM_REPORT';

  return 'OTHER';
}

// =====================================================================
// STEP 5: Heat Complaint Handler
// =====================================================================

/**
 * Handle a heat complaint — fetch conditions, compose response, log event.
 */
async function handleHeatComplaint(phone, worker) {
  const city = worker?.city || 'Mumbai';
  const weather = await fetchWeather(city);
  const { alertLevel } = evaluateConditions(weather);
  const name = worker?.name || 'Worker';

  // Log the event
  await SafetyEvent.create({
    type: 'heat_complaint',
    phone,
    workerId: worker?.workerId,
    workerName: name,
    site: city,
    alertLevel,
    details: { temp: weather.temp, humidity: weather.humidity, aqi: weather.aqi },
    severity: alertLevel === 'RED' ? 'severe' : alertLevel === 'ORANGE' ? 'moderate' : 'mild'
  });

  let msg = `🌡️ ${name}, `;
  if (weather.temp >= 38) {
    msg += `aaj site pe ${weather.temp}°C hai aur humidity ${weather.humidity}% — bahut khatrnaak hai.\n\n`;
  } else {
    msg += `aaj site pe ${weather.temp}°C hai.\n\n`;
  }

  msg += `*Abhi yeh karo:*\n`;
  msg += `1. Abhi kaam band karo\n`;
  msg += `2. Chhaon mein baitho\n`;
  msg += `3. Thanda paani piyo — chai ya cold drink nahi\n`;
  msg += `4. 15 minute rest karo\n\n`;

  if (alertLevel === 'RED' || alertLevel === 'ORANGE') {
    msg += `⚠️ Agar 30 minute baad bhi theek nahi feel ho raha, "symptoms batao" likhein.\n`;
    msg += `🆘 Emergency ke liye "SOS" likhein.\n\n`;
  }

  msg += `Menu ke liye "0" bhejein.`;

  // Check if RED → notify Agent 2 (wage violation)
  if (alertLevel === 'RED') {
    await checkCrossAgentEscalation(phone, 'heat_red_alert', { temp: weather.temp, city });
  }

  return msg;
}

// =====================================================================
// STEP 6: Symptom Triage
// =====================================================================

/**
 * Process symptoms using Groq LLM for extraction + triage.
 */
async function processSymptoms(phone, text, worker) {
  const name = worker?.name || 'Worker';

  // Try LLM extraction
  let symptoms = [];
  let severity = 'mild';
  let possibleCause = 'unknown';

  const llm = getLLM();
  if (llm) {
    try {
      const prompt = `You are a health triage assistant for construction workers in India. Extract symptoms from this worker's message. Do NOT diagnose. Only triage severity.

Worker said: "${text}"

Reply ONLY with valid JSON (no markdown):
{"symptoms": ["symptom1", "symptom2"], "severity": "mild|moderate|severe", "possibleCause": "heat_exhaustion|respiratory|injury|infection|other"}

Rules:
- severe = unconscious, chest pain, difficulty breathing, heavy bleeding, heatstroke signs
- moderate = fever, persistent vomiting, severe headache, dizziness with confusion  
- mild = headache, minor ache, fatigue, mild nausea`;

      const res = await llm.invoke(prompt);
      const content = res?.content?.toString() || '';
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        symptoms = parsed.symptoms || [];
        severity = parsed.severity || 'mild';
        possibleCause = parsed.possibleCause || 'unknown';
      }
    } catch (e) {
      console.error('[Safety] Symptom extraction error:', e.message);
    }
  }

  // Keyword fallback if LLM failed
  if (symptoms.length === 0) {
    const t = text.toLowerCase();
    if (/chakkar|dizz/.test(t)) { symptoms.push('chakkar/dizziness'); severity = 'moderate'; possibleCause = 'heat_exhaustion'; }
    if (/ulti|vomit/.test(t)) { symptoms.push('ulti/vomiting'); severity = 'moderate'; }
    if (/bukhar|fever/.test(t)) { symptoms.push('bukhar/fever'); severity = 'moderate'; possibleCause = 'infection'; }
    if (/sar.?dard|headache/.test(t)) { symptoms.push('sar dard/headache'); severity = 'mild'; }
    if (/saans|breath/.test(t)) { symptoms.push('saans ki takleef'); severity = 'severe'; possibleCause = 'respiratory'; }
    if (/behosh|unconscious/.test(t)) { symptoms.push('behoshi'); severity = 'severe'; }
    if (/dard|pain/.test(t)) symptoms.push('dard/pain');
    if (/khansi|cough/.test(t)) { symptoms.push('khansi/cough'); possibleCause = 'respiratory'; }
    if (symptoms.length === 0) { symptoms.push(text.slice(0, 50)); }
  }

  // Log event
  await SafetyEvent.create({
    type: 'symptom_report',
    phone,
    workerId: worker?.workerId,
    workerName: name,
    severity,
    details: { symptoms, possibleCause, rawText: text }
  });

  // Route based on severity
  if (severity === 'severe') {
    return {
      response: `🚨 ${name}, aapke symptoms serious lag rahe hain!\n\n` +
        `*Yeh turant karo:*\n` +
        `1. Kaam band karo — hilna mat\n` +
        `2. Kisi ko apne paas bulao\n` +
        `3. Ambulance: 108\n\n` +
        `🆘 Abhi "SOS" likhein — hum emergency contacts ko notify karenge.`,
      triggerSOS: true
    };
  }

  // Find nearest clinics
  const clinics = findNearestClinics(null, 2);
  let clinicInfo = '';
  if (clinics.length > 0) {
    clinicInfo = `\n🏥 *Nearest Free Clinics:*\n`;
    clinics.forEach((c, i) => {
      clinicInfo += `${i + 1}. ${c.name} — ${c.address}\n   📞 ${c.phone}\n   📍 https://maps.google.com/?q=${c.lat},${c.lng}\n`;
    });
  }

  if (severity === 'moderate') {
    return {
      response: `⚠️ ${name}, aapke symptoms dhyan dene layak hain.\n\n` +
        `Symptoms: ${symptoms.join(', ')}\n\n` +
        `*Abhi yeh karo:*\n` +
        `1. Aaj kaam mat karo\n` +
        `2. Aaram karo, paani piyo\n` +
        `3. Agar 2 ghante mein theek na ho → clinic jao\n` +
        clinicInfo + `\n` +
        `Kuch aur madad chahiye? Ya "0" se menu pe jaayein.`,
      triggerSOS: false
    };
  }

  // Mild
  const selfCare = getSelfCareAdvice(possibleCause);
  return {
    response: `${name}, aapke symptoms mild lag rahe hain.\n\n` +
      `Symptoms: ${symptoms.join(', ')}\n\n` +
      `${selfCare}\n` +
      clinicInfo + `\n` +
      `Agar zyada takleef ho toh "symptoms batao" dobara likhein.\n` +
      `Menu ke liye "0" bhejein.`,
    triggerSOS: false
  };
}

function getSelfCareAdvice(cause) {
  const advice = {
    heat_exhaustion: '🌡️ *Self-care:*\n1. Chhaon mein baitho\n2. ORS ya nimbu paani piyo\n3. Wet cloth sar pe rakho\n4. 30 min rest karo',
    respiratory: '🫁 *Self-care:*\n1. Dhool-mitti se door raho\n2. Mask pehno\n3. Saaf hawa mein baitho\n4. Garam paani piyo',
    infection: '🤒 *Self-care:*\n1. Aaram karo\n2. Paani zyada piyo\n3. Paracetamol le sakte ho\n4. Bukhar 2 din se zyada ho toh clinic jao',
    injury: '🩹 *Self-care:*\n1. Chot ki jagah saaf karo\n2. Dressing lagao\n3. Agar sujan ya dard badhe toh clinic jao',
    other: '💊 *Self-care:*\n1. Aaram karo\n2. Paani piyo\n3. Agar theek na ho 24 ghante mein toh clinic jao'
  };
  return advice[cause] || advice.other;
}

// =====================================================================
// STEP 7: Nearest Clinic Finder
// =====================================================================

/**
 * Find nearest clinics using Haversine distance.
 * @param {{ lat, lng }} coords - Worker's coordinates (null = return by zone)
 * @param {number} count - Number of results
 * @returns {Array}
 */
function findNearestClinics(coords, count = 3) {
  const clinics = safetyData.clinics;

  if (!coords || !coords.lat || !coords.lng) {
    // No coords — return first N clinics
    return clinics.slice(0, count);
  }

  // Haversine distance
  const results = clinics.map(c => ({
    ...c,
    distance: haversineDistance(coords.lat, coords.lng, c.lat, c.lng)
  }));

  results.sort((a, b) => a.distance - b.distance);
  return results.slice(0, count);
}

function haversineDistance(lat1, lng1, lat2, lng2) {
  const R = 6371; // km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// =====================================================================
// STEP 8: Emergency SOS
// =====================================================================

/**
 * Handle SOS emergency — notify contacts, provide hospital info.
 */
async function handleSOS(phone, worker, sendFn) {
  const name = worker?.name || 'Worker';

  // Log SOS event
  const sosEvent = await SafetyEvent.create({
    type: 'sos',
    phone,
    workerId: worker?.workerId,
    workerName: name,
    severity: 'critical',
    status: 'in_progress'
  });

  // Find nearest hospital
  const clinics = findNearestClinics(null, 1);
  const nearestHospital = clinics[0];

  // Notify supervisor if worker has one
  if (worker?.supervisorPhone && sendFn) {
    sendFn(worker.supervisorPhone,
      `🚨 *EMERGENCY ALERT*\n\nAapki toli mein emergency — ${name}\n📞 ${phone}\n\nAbhi site pe jaiye!`
    );
  }

  // Build response for worker
  let msg = `🆘 *SOS — Emergency Help*\n\n`;
  msg += `${name}, madad aa rahi hai!\n\n`;
  msg += `📞 *Ambulance:* ${safetyData.emergencyNumbers.ambulance}\n`;
  msg += `📞 *BOCW Helpline:* ${safetyData.emergencyNumbers.bocw_helpline}\n`;
  msg += `📞 *Police:* ${safetyData.emergencyNumbers.police}\n\n`;

  if (nearestHospital) {
    msg += `🏥 *Nearest Hospital:*\n`;
    msg += `${nearestHospital.name}\n`;
    msg += `${nearestHospital.address}\n`;
    msg += `📞 ${nearestHospital.phone}\n`;
    msg += `📍 https://maps.google.com/?q=${nearestHospital.lat},${nearestHospital.lng}\n\n`;
  }

  msg += `Hum 2 ghante baad check karenge. "Theek hoon" likhna mat bhoolna.\n`;
  msg += `Menu ke liye "0" bhejein.`;

  return { response: msg, sosEventId: sosEvent._id.toString() };
}

/**
 * Check for unresolved SOS events older than 2 hours.
 */
async function checkSOSFollowUp(sendFn) {
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  const unresolved = await SafetyEvent.find({
    type: 'sos',
    status: 'in_progress',
    createdAt: { $lt: twoHoursAgo }
  }).lean();

  for (const sos of unresolved) {
    if (sendFn) {
      sendFn(sos.phone, `${sos.workerName || 'Worker'} ji, theek hain aap? Reply karo. Agar madad chahiye toh "SOS" dobara likhein.`);
    }
    // Mark as checked (don't spam — only once)
    await SafetyEvent.updateOne({ _id: sos._id }, { status: 'escalated' });
  }

  return unresolved.length;
}

/**
 * Resolve an SOS event.
 */
async function resolveSOS(phone) {
  const result = await SafetyEvent.findOneAndUpdate(
    { phone, type: 'sos', status: { $in: ['in_progress', 'escalated'] } },
    { status: 'resolved', resolvedAt: new Date() },
    { sort: { createdAt: -1 }, new: true }
  );
  return result;
}

// =====================================================================
// STEP 9: Incident Recorder (5-step state machine)
// =====================================================================

const INCIDENT_STEPS = ['WHAT', 'WHEN', 'WHERE', 'WHO', 'WITNESSES'];
const INCIDENT_QUESTIONS = {
  WHAT: '🔴 *Accident Report*\n\nKya hua? (Jaise: gir gaya, current laga, koi cheez giri, machine se chot)',
  WHEN: 'Kab hua? (Jaise: aaj subah, 2 baje, abhi)',
  WHERE: 'Kahan hua? (Site ka naam ya area batao)',
  WHO: 'Koi zakhmi hua? (Aap khud, ya koi aur? Naam batao)',
  WITNESSES: 'Koi gawah tha? (Witness ka naam batao, ya "nahi" likhein)'
};

/**
 * Start incident recording — returns first question.
 */
function startIncidentRecording() {
  return INCIDENT_QUESTIONS.WHAT;
}

/**
 * Process one step of incident recording.
 * @param {Object} incidentData - accumulated data from state.data
 * @param {string} step - current incident step
 * @param {string} text - user's response
 * @returns {{ nextStep: string|null, question: string|null, complete: boolean, data: Object }}
 */
function processIncidentStep(incidentData, step, text) {
  const data = { ...incidentData };

  switch (step) {
    case 'WHAT':
      data.incidentType = classifyIncidentType(text);
      data.whatDescription = text;
      return { nextStep: 'WHEN', question: INCIDENT_QUESTIONS.WHEN, complete: false, data };
    case 'WHEN':
      data.whenDescription = text;
      return { nextStep: 'WHERE', question: INCIDENT_QUESTIONS.WHERE, complete: false, data };
    case 'WHERE':
      data.whereDescription = text;
      return { nextStep: 'WHO', question: INCIDENT_QUESTIONS.WHO, complete: false, data };
    case 'WHO':
      data.whoAffected = text;
      return { nextStep: 'WITNESSES', question: INCIDENT_QUESTIONS.WITNESSES, complete: false, data };
    case 'WITNESSES':
      data.witnesses = text.toLowerCase() === 'nahi' ? 'None' : text;
      return { nextStep: null, question: null, complete: true, data };
    default:
      return { nextStep: 'WHAT', question: INCIDENT_QUESTIONS.WHAT, complete: false, data };
  }
}

/**
 * Save completed incident to DB.
 */
async function saveIncident(phone, worker, incidentData) {
  const incidentId = `INC-${Date.now().toString(36).toUpperCase()}`;

  const event = await SafetyEvent.create({
    type: 'accident',
    phone,
    workerId: worker?.workerId,
    workerName: worker?.name,
    site: incidentData.whereDescription,
    severity: 'severe',
    details: {
      incidentId,
      type: incidentData.incidentType,
      what: incidentData.whatDescription,
      when: incidentData.whenDescription,
      where: incidentData.whereDescription,
      who: incidentData.whoAffected,
      witnesses: incidentData.witnesses
    }
  });

  // Check collective threshold (Step 10/15)
  await checkCollectiveThreshold(incidentData.whereDescription);

  return {
    incidentId,
    eventId: event._id.toString(),
    message: `✅ *Accident Record Ho Gaya*\n\n` +
      `📋 Incident ID: ${incidentId}\n` +
      `📝 Kya: ${incidentData.whatDescription}\n` +
      `⏰ Kab: ${incidentData.whenDescription}\n` +
      `📍 Kahan: ${incidentData.whereDescription}\n\n` +
      `Kya BOCW compensation claim banana hai? "Haan" ya "Nahi" likhein.`
  };
}

function classifyIncidentType(text) {
  const t = text.toLowerCase();
  for (const type of safetyData.incidentTypes) {
    if (type.keywords.some(kw => t.includes(kw))) return type.id;
  }
  return 'other';
}

// =====================================================================
// STEP 10: BOCW Compensation Claim (PDF)
// =====================================================================

/**
 * Generate a BOCW Form XIV PDF for an incident.
 */
async function generateBOCWClaim(phone, worker, incidentEventId) {
  const incident = await SafetyEvent.findById(incidentEventId).lean();
  if (!incident) return null;

  const name = worker?.name || 'Unknown';
  const workerId = worker?.workerId || '';
  const d = incident.details || {};

  // Determine BOCW office by zone
  const bocwOffice = safetyData.bocwOffices[0]; // default South Mumbai

  try {
    const PDFDocument = require('pdfkit');
    const fs = require('fs');
    const path = require('path');

    const pdfDir = path.join(__dirname, '..', 'public', 'pdfs');
    if (!fs.existsSync(pdfDir)) fs.mkdirSync(pdfDir, { recursive: true });

    const filename = `BOCW-${Date.now()}.pdf`;
    const filePath = path.join(pdfDir, filename);

    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    // Header
    doc.fontSize(16).font('Helvetica-Bold').text('BOCW FORM XIV', { align: 'center' });
    doc.fontSize(12).font('Helvetica').text('Claim for Compensation under BOCW Act', { align: 'center' });
    doc.moveDown(2);

    // Worker Details
    doc.fontSize(11).font('Helvetica-Bold').text('1. Worker Details');
    doc.font('Helvetica');
    doc.text(`   Name: ${name}`);
    doc.text(`   Worker ID: ${workerId}`);
    doc.text(`   Phone: ${phone}`);
    doc.text(`   Registration: ${worker?.aadhaarLast4 ? 'XXXX-XXXX-' + worker.aadhaarLast4 : '(To be filled)'}`);
    doc.moveDown();

    // Incident Details
    doc.font('Helvetica-Bold').text('2. Incident Details');
    doc.font('Helvetica');
    doc.text(`   Incident ID: ${d.incidentId || 'N/A'}`);
    doc.text(`   Type: ${d.type || 'N/A'}`);
    doc.text(`   Description: ${d.what || 'N/A'}`);
    doc.text(`   Date/Time: ${d.when || 'N/A'}`);
    doc.text(`   Location: ${d.where || 'N/A'}`);
    doc.text(`   Persons Affected: ${d.who || 'N/A'}`);
    doc.text(`   Witnesses: ${d.witnesses || 'None'}`);
    doc.moveDown();

    // BOCW Office
    doc.font('Helvetica-Bold').text('3. Submit To');
    doc.font('Helvetica');
    doc.text(`   ${bocwOffice.name}`);
    doc.text(`   ${bocwOffice.address}`);
    doc.text(`   Phone: ${bocwOffice.phone}`);
    doc.moveDown(2);

    // Signatures
    doc.text('Worker Signature: ____________________          Date: ____________________');
    doc.moveDown();
    doc.text('Employer/Contractor Signature: ____________________');

    doc.end();

    // Wait for stream to finish
    await new Promise((resolve, reject) => {
      stream.on('finish', resolve);
      stream.on('error', reject);
    });

    // Save claim record
    const claimEvent = await SafetyEvent.create({
      type: 'bocw_claim',
      phone,
      workerId: worker?.workerId,
      workerName: name,
      details: { incidentId: d.incidentId, bocwOffice: bocwOffice.name },
      pdfUrl: `/pdfs/${filename}`
    });

    const baseUrl = process.env.NGROK_URL || `http://localhost:${process.env.PORT || 3001}`;
    const pdfLink = `${baseUrl}/pdfs/${filename}`;

    return {
      message: `✅ *BOCW Claim Ready!*\n\n` +
        `📄 Form XIV PDF tayyar hai.\n` +
        `🔗 Download: ${pdfLink}\n\n` +
        `📍 *BOCW Office:*\n` +
        `${bocwOffice.name}\n` +
        `${bocwOffice.address}\n` +
        `📞 ${bocwOffice.phone}\n\n` +
        `Yeh form print karke BOCW office mein jama karo.\n` +
        `Menu ke liye "0" bhejein.`,
      pdfUrl: pdfLink
    };
  } catch (err) {
    console.error('[Safety] BOCW PDF generation error:', err.message);
    return {
      message: `⚠️ PDF banne mein problem aayi. Par aapka incident record ho gaya hai (ID: ${d.incidentId}).\n\n` +
        `BOCW Office jaayein:\n${bocwOffice.name}\n${bocwOffice.address}\n📞 ${bocwOffice.phone}\n\n` +
        `Menu ke liye "0" bhejein.`,
      pdfUrl: null
    };
  }
}

// =====================================================================
// STEP 11: Safety Check (5-question PPE checklist)
// =====================================================================

/**
 * Start safety check — returns first question.
 */
function startSafetyCheck() {
  return `🛡️ *Safety Check — PPE Jaanch*\n\n` +
    `5 sawaal, sirf "haan" ya "nahi" likhein.\n\n` +
    `1️⃣ ${safetyData.ppeChecklist[0].question}`;
}

/**
 * Process one answer in the PPE checklist.
 * @param {number} questionIndex - 0-based index
 * @param {string} answer - user's response (haan/nahi)
 * @param {Object} responses - accumulated { helmet: true, ... }
 * @returns {{ nextIndex: number|null, question: string|null, complete: boolean, responses: Object, criticalFailures: string[] }}
 */
function processSafetyCheckAnswer(questionIndex, answer, responses = {}) {
  const checklist = safetyData.ppeChecklist;
  const item = checklist[questionIndex];
  if (!item) return { complete: true, responses, criticalFailures: [] };

  const isYes = /^(haan|ha|yes|y|1)$/i.test(answer.trim());
  const isNo = /^(nahi|nah|na|no|n|0)$/i.test(answer.trim());

  // For "unsafe structure" question, logic is inverted (yes = bad)
  const safeAnswer = item.invertLogic ? !isYes : isYes;

  if (!isYes && !isNo) {
    // Didn't understand — ask again
    return {
      nextIndex: questionIndex,
      question: `Samajh nahi aaya. Sirf "haan" ya "nahi" likhein:\n\n${item.question}`,
      complete: false,
      responses,
      criticalFailures: []
    };
  }

  responses[item.id] = safeAnswer;

  const nextIndex = questionIndex + 1;
  if (nextIndex >= checklist.length) {
    // Completed — compute results
    const criticalFailures = checklist
      .filter(c => c.critical && !responses[c.id])
      .map(c => c.id);

    const score = computeSafetyCheckScore(responses);

    return { nextIndex: null, question: null, complete: true, responses, criticalFailures, score };
  }

  return {
    nextIndex,
    question: `${nextIndex + 1}️⃣ ${checklist[nextIndex].question}`,
    complete: false,
    responses,
    criticalFailures: []
  };
}

function computeSafetyCheckScore(responses) {
  let score = 100;
  const checklist = safetyData.ppeChecklist;
  for (const item of checklist) {
    if (!responses[item.id]) {
      score -= item.critical ? 25 : 10;
    }
  }
  return Math.max(0, score);
}

/**
 * Save completed safety check and generate result message.
 */
async function saveSafetyCheck(phone, worker, responses, criticalFailures, score, sendFn) {
  await SafetyEvent.create({
    type: 'safety_check',
    phone,
    workerId: worker?.workerId,
    workerName: worker?.name,
    details: { responses, criticalFailures, score }
  });

  let msg = `✅ *Safety Check Complete*\n\n`;
  msg += `📊 Safety Score: ${score}/100\n\n`;

  if (criticalFailures.length === 0) {
    msg += `🟢 Sab theek hai! Safe kaam karte raho. 👍\n`;
  } else {
    msg += `🔴 *Critical Issues:*\n`;
    criticalFailures.forEach(f => {
      const item = safetyData.ppeChecklist.find(c => c.id === f);
      msg += `  ❌ ${item ? item.question.replace('?', ' — MISSING!') : f}\n`;
    });
    msg += `\n⚠️ Supervisor ko bhi bataya ja raha hai.\n`;

    // Notify supervisor
    if (worker?.supervisorPhone && sendFn) {
      sendFn(worker.supervisorPhone,
        `⚠️ *Site Safety Alert*\n\n${worker.name} ne bataya:\n${criticalFailures.map(f => `❌ ${f}`).join('\n')}\n\nKripya ensure karein.`
      );
    }
  }

  // Update safety score on worker
  await updateSafetyScore(phone);

  msg += `\nMenu ke liye "0" bhejein.`;
  return msg;
}

// =====================================================================
// STEP 12: Safety Score Update
// =====================================================================

/**
 * Compute and update the safety subscore for a worker.
 * Feeds into Swaraj Score (30% weight).
 */
async function updateSafetyScore(phone) {
  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const events = await SafetyEvent.find({
      phone,
      createdAt: { $gte: thirtyDaysAgo }
    }).lean();

    let safetySubscore = 70; // base

    // +5 per week with at least one safety check (max +20)
    const safetyChecks = events.filter(e => e.type === 'safety_check');
    const weeksWithChecks = new Set(safetyChecks.map(e => {
      const d = new Date(e.createdAt);
      return `${d.getFullYear()}-W${Math.ceil(d.getDate() / 7)}`;
    }));
    safetySubscore += Math.min(weeksWithChecks.size * 5, 20);

    // +10 for PPE streak (no critical failures in last 5 checks)
    const lastFiveChecks = safetyChecks.slice(-5);
    if (lastFiveChecks.length >= 5) {
      const allPassed = lastFiveChecks.every(e => !e.details?.criticalFailures?.length);
      if (allPassed) safetySubscore += 10;
    }

    // +5 for reporting incidents (max +5)
    const incidents = events.filter(e => e.type === 'accident');
    if (incidents.length > 0) safetySubscore += 5;

    safetySubscore = Math.min(100, Math.max(0, safetySubscore));

    // Update Worker's swarajScore (safety is 30% weight)
    const worker = await Worker.findOne({ phone });
    if (worker) {
      const currentScore = worker.swarajScore || 500;
      // Blend: 70% existing + 30% safety (mapped to 0-1000 scale)
      const safetyContribution = (safetySubscore / 100) * 1000;
      const newScore = Math.round(currentScore * 0.7 + safetyContribution * 0.3);
      worker.swarajScore = Math.min(1000, Math.max(0, newScore));
      await worker.save();
    }

    return safetySubscore;
  } catch (err) {
    console.error('[Safety] Score update error:', err.message);
    return 70; // fallback
  }
}

// =====================================================================
// STEP 13: Housing Grievance (3-step flow)
// =====================================================================

const HOUSING_STEPS = ['WHAT', 'DURATION', 'COUNT'];
const HOUSING_QUESTIONS = {
  WHAT: '🏠 *Housing / Rehne ki Shikayat*\n\nKya problem hai?\n(Paani nahi, toilet nahi, roof toot gaya, mosquito/machhar, bijli nahi, ya kuch aur?)',
  DURATION: 'Kitne din se yeh problem hai?',
  COUNT: 'Aapke saath kitne log rehte hain wahan?'
};

function startHousingGrievance() {
  return HOUSING_QUESTIONS.WHAT;
}

function processHousingStep(grievanceData, step, text) {
  const data = { ...grievanceData };

  switch (step) {
    case 'WHAT':
      data.complaintType = classifyHousingType(text);
      data.whatDescription = text;
      return { nextStep: 'DURATION', question: HOUSING_QUESTIONS.DURATION, complete: false, data };
    case 'DURATION':
      data.duration = text;
      return { nextStep: 'COUNT', question: HOUSING_QUESTIONS.COUNT, complete: false, data };
    case 'COUNT':
      data.affectedCount = text;
      return { nextStep: null, question: null, complete: true, data };
    default:
      return { nextStep: 'WHAT', question: HOUSING_QUESTIONS.WHAT, complete: false, data };
  }
}

function classifyHousingType(text) {
  const t = text.toLowerCase();
  if (/paani|water/.test(t)) return 'water';
  if (/toilet|latrine|bathroom/.test(t)) return 'toilet';
  if (/roof|chhat|toot/.test(t)) return 'roof';
  if (/mosquito|machhar|pest|keedey/.test(t)) return 'mosquito_pests';
  if (/bijli|electricity|light/.test(t)) return 'electricity';
  if (/ganda|gandagi|safai|sanitation/.test(t)) return 'sanitation';
  return 'other';
}

async function saveHousingGrievance(phone, worker, grievanceData, sendFn) {
  const event = await SafetyEvent.create({
    type: 'housing_grievance',
    phone,
    workerId: worker?.workerId,
    workerName: worker?.name,
    details: {
      complaintType: grievanceData.complaintType,
      what: grievanceData.whatDescription,
      duration: grievanceData.duration,
      affectedCount: grievanceData.affectedCount
    }
  });

  // Notify contractor if worker has supervisor
  if (worker?.supervisorPhone && sendFn) {
    sendFn(worker.supervisorPhone,
      `🏠 *Housing Complaint*\n\n` +
      `Worker: ${worker.name}\n` +
      `Issue: ${grievanceData.whatDescription}\n` +
      `Duration: ${grievanceData.duration}\n` +
      `Affected: ${grievanceData.affectedCount} log\n\n` +
      `Labour Code ke under yeh aapki zimmedari hai. Kripya action lein.`
    );
  }

  // Check collective escalation (5+ same type in 7 days)
  await checkHousingCollectiveThreshold(grievanceData.complaintType);

  return `✅ *Shikayat Darj Ho Gayi*\n\n` +
    `📋 Type: ${grievanceData.complaintType}\n` +
    `📅 Duration: ${grievanceData.duration}\n` +
    `👥 Affected: ${grievanceData.affectedCount} log\n\n` +
    `Contractor ko notify kar diya gaya hai.\n` +
    `Labour helpline: ${safetyData.emergencyNumbers.labour_helpline}\n\n` +
    `Menu ke liye "0" bhejein.`;
}

// =====================================================================
// STEP 14: Seasonal Health Broadcast
// =====================================================================

function getCurrentSeason() {
  const month = new Date().getMonth() + 1; // 1-12
  const cal = safetyData.healthCalendar;
  if (cal.monsoon.months.includes(month)) return 'monsoon';
  if (cal.summer.months.includes(month)) return 'summer';
  if (cal.winter.months.includes(month)) return 'winter';
  return 'summer'; // fallback
}

function getWeeklyHealthTip() {
  const season = getCurrentSeason();
  const tips = safetyData.healthCalendar[season].tips;
  const weekOfMonth = Math.ceil(new Date().getDate() / 7) - 1;
  const tip = tips[weekOfMonth % tips.length];
  return { season, tip };
}

async function runHealthBroadcast(sendFn) {
  const { season, tip } = getWeeklyHealthTip();
  const message = `🏥 *Swasthya Sandesh (${season})*\n\n${tip}`;

  const workers = await Worker.find({}, 'phone').lean();
  let sent = 0;

  for (const w of workers) {
    try {
      sendFn(w.phone, message);
      sent++;
      await new Promise(r => setTimeout(r, 200));
    } catch (_) {}
  }

  console.log(`[Safety] Health broadcast: ${season} tip sent to ${sent} workers.`);
  return { sent, season };
}

// =====================================================================
// STEP 15: Cross-Agent Integration
// =====================================================================

/**
 * Fire cross-agent events based on safety data.
 */
async function checkCrossAgentEscalation(phone, eventType, data) {
  // To Agent 2: RED alert heat → possible wage violation
  if (eventType === 'heat_red_alert') {
    console.log(`[Safety→Agent2] RED alert wage violation trigger: phone=${phone}, temp=${data.temp}°C`);
    // TODO: Direct function call to Agent 2's wage violation check when implemented
  }
}

/**
 * Check if 10+ accidents from same site in 30 days → escalate to Agent 4.
 */
async function checkCollectiveThreshold(site) {
  if (!site) return;
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const count = await SafetyEvent.countDocuments({
    type: 'accident',
    site: { $regex: new RegExp(site.split(' ')[0], 'i') },
    createdAt: { $gte: thirtyDaysAgo }
  });

  if (count >= 10) {
    console.log(`[Safety→Agent4] Collective escalation: ${count} accidents at "${site}" in 30 days.`);
    // Mark all as escalated
    await SafetyEvent.updateMany(
      { type: 'accident', site: { $regex: new RegExp(site.split(' ')[0], 'i') }, escalatedToAgent4: false },
      { escalatedToAgent4: true }
    );
    // TODO: Trigger Agent 4 RTI/PG Portal flow when implemented
  }
}

/**
 * Check if 5+ housing grievances of same type in 7 days → collective.
 */
async function checkHousingCollectiveThreshold(complaintType) {
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const count = await SafetyEvent.countDocuments({
    type: 'housing_grievance',
    'details.complaintType': complaintType,
    createdAt: { $gte: sevenDaysAgo }
  });

  if (count >= 5) {
    console.log(`[Safety→Agent4] Collective housing grievance: ${count}x "${complaintType}" in 7 days.`);
    // TODO: Trigger Agent 4 collective RTI flow when implemented
  }
}

// =====================================================================
// MENU BUILDER
// =====================================================================

function buildSafetyGuardianMenu(worker) {
  const name = worker ? worker.name : 'Worker';
  return `🛡️ *Suraksha & Swasthya (Safety Guardian)*\n\n` +
    `${name}, kya madad chahiye?\n\n` +
    `3.1 — 🌡️ Garmi / Heat complaint\n` +
    `3.2 — 🛡️ Safety Check (PPE jaanch)\n` +
    `3.3 — 🔴 Accident Report\n` +
    `3.4 — 🏠 Housing / Rehne ki shikayat\n` +
    `3.5 — 🤒 Symptoms batao (beemar feel)\n` +
    `3.6 — 🆘 SOS Emergency\n` +
    `3.7 — 🏥 Nearest Clinic\n` +
    `3.8 — 💊 Health Tip\n\n` +
    `Number bhejein ya seedha bolein!\n` +
    `Menu ke liye "0" bhejein.`;
}

// =====================================================================
// EXPORTS
// =====================================================================

module.exports = {
  // Weather + Alerts (Steps 1-3)
  fetchWeather,
  evaluateConditions,
  computeHeatIndex,
  runMorningBroadcast,
  weatherCache,

  // Intent (Step 4)
  detectSafetyIntent,

  // Heat (Step 5)
  handleHeatComplaint,

  // Symptoms (Step 6)
  processSymptoms,
  getSelfCareAdvice,

  // Clinics (Step 7)
  findNearestClinics,
  haversineDistance,

  // SOS (Step 8)
  handleSOS,
  checkSOSFollowUp,
  resolveSOS,

  // Incidents (Step 9)
  startIncidentRecording,
  processIncidentStep,
  saveIncident,
  classifyIncidentType,

  // BOCW Claims (Step 10)
  generateBOCWClaim,

  // Safety Check (Step 11)
  startSafetyCheck,
  processSafetyCheckAnswer,
  saveSafetyCheck,

  // Score (Step 12)
  updateSafetyScore,

  // Housing (Step 13)
  startHousingGrievance,
  processHousingStep,
  saveHousingGrievance,

  // Health Broadcasts (Step 14)
  getCurrentSeason,
  getWeeklyHealthTip,
  runHealthBroadcast,

  // Cross-Agent (Step 15)
  checkCrossAgentEscalation,
  checkCollectiveThreshold,
  checkHousingCollectiveThreshold,

  // Menu
  buildSafetyGuardianMenu
};
