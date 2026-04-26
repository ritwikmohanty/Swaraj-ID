/**
 * Civic Voice Assistant Server
 * Voice-Based Civic Operating System for Maharashtra's Informal Citizens
 */

require('dotenv').config();
const express = require('express');
const { connectDB } = require('./config/db');
const cors = require('cors');
const voiceRouter = require('./routes/voice');
const supervisorVoiceRouter = require('./routes/supervisorVoice');
const workerRouter = require('./routes/worker');
const messageRouter = require('./routes/message');
const verifyRouter = require('./routes/verify');
const contractorRouter = require('./routes/contractor');
const internalRouter = require('./routes/internal');
const { getAllActiveCalls } = require('./services/conversationState');
const { logCall, logError } = require('./utils/logger');
const blockchain = require('./services/blockchainService');
const twilio = require('twilio');
const cron = require('node-cron');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;

// Initialize Twilio client
const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve generated PDFs (BOCW claims etc.)
app.use('/pdfs', express.static(path.join(__dirname, 'public', 'pdfs')));

// Health check endpoint
app.get('/health', (req, res) => {
  const { isDBConnected } = require('./config/db');
  res.json({
    status: 'ok',
    service: 'Civic Voice Assistant',
    timestamp: new Date().toISOString(),
    activeCalls: getAllActiveCalls().length,
    mongodb: isDBConnected(),
    blockchain: {
      enabled: blockchain.isEnabled(),
      contract: blockchain.CONTRACT_ADDRESS
    }
  });
});

// Voice webhook routes
app.use('/voice/supervisor', supervisorVoiceRouter);
// If a general Twilio voice call hits /voice, bounce it immediately to the new Worker IVR
app.use('/voice', (req, res) => {
  const twilio = require('twilio');
  const response = new twilio.twiml.VoiceResponse();
  response.redirect({ method: 'POST' }, '/worker');
  res.type('text/xml').send(response.toString());
});

// Worker IVR routes (Mazdoor Sahayata - LangChain Daily Logs)
app.use('/worker', workerRouter);

// SMS / WhatsApp messaging webhook (text + voice notes)
app.use('/sms', messageRouter);

// Verification page + QR code generation
app.use('/', verifyRouter);

// Contractor dashboard
app.use('/contractor', contractorRouter);

// Internal event receiver (cross-server bridge from IVR)
app.use('/internal', internalRouter);

// Admin endpoint to view active calls (for monitoring)
app.get('/admin/active-calls', (req, res) => {
  try {
    const activeCalls = getAllActiveCalls();
    res.json({
      success: true,
      count: activeCalls.length,
      calls: activeCalls
    });
  } catch (error) {
    logError(null, 'Error fetching active calls', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch active calls'
    });
  }
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    service: 'Civic Voice Assistant',
    version: '2.0.0',
    status: 'running',
    endpoints: {
      health: '/health',
      voice: '/voice',
      worker: '/worker',
      sms: '/sms',
      verify: '/verify/:address',
      qr: '/qr/:address',
      contractor: '/contractor',
      admin: '/admin/active-calls'
    }
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  logError(req.body?.CallSid || null, 'Server error', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    path: req.path
  });
});

// Start server
app.listen(PORT, async () => {
  const dbOk = await connectDB();
  if (dbOk) {
    const { loadSessionsFromDB } = require('./services/messageState');
    await loadSessionsFromDB();
    const { scheduleFraudDetection } = require('./jobs/fraudDetection');
    scheduleFraudDetection();

    // ── Agent 3: Safety Guardian Cron Jobs ──────────────────────
    const safety = require('./services/safetyGuardianService');
    const safetyWhatsApp = (phone, body) => {
      try {
        const accountSid = process.env.TWILIO_ACCOUNT_SID;
        const authToken = process.env.TWILIO_AUTH_TOKEN;
        const fromNum = process.env.TWILIO_WHATSAPP_NUMBER || process.env.TWILIO_PHONE_NUMBER;
        if (!accountSid || !authToken || !fromNum) return;
        const client = twilio(accountSid, authToken);
        const to = phone.startsWith('whatsapp:') ? phone : `whatsapp:${phone.startsWith('+') ? phone : '+91' + phone.replace(/\D/g, '').slice(-10)}`;
        const from = fromNum.startsWith('whatsapp:') ? fromNum : `whatsapp:${fromNum}`;
        client.messages.create({ body, from, to }).catch(e => console.error('[Safety Cron] Send error:', e.message));
      } catch (e) { console.error('[Safety Cron] Error:', e.message); }
    };

    // Weather cache refresh: 6am & 12pm IST
    cron.schedule('0 6,12 * * *', async () => {
      console.log('[Safety Cron] Refreshing weather cache...');
      await safety.fetchWeather('Mumbai');
    }, { timezone: 'Asia/Kolkata' });

    // Morning safety broadcast: 6:30am IST
    cron.schedule('30 6 * * *', async () => {
      console.log('[Safety Cron] Running morning broadcast...');
      await safety.runMorningBroadcast(safetyWhatsApp);
    }, { timezone: 'Asia/Kolkata' });

    // Weekly health tip: Monday 7am IST
    cron.schedule('0 7 * * 1', async () => {
      console.log('[Safety Cron] Running health broadcast...');
      await safety.runHealthBroadcast(safetyWhatsApp);
    }, { timezone: 'Asia/Kolkata' });

    // SOS follow-up check: every hour
    cron.schedule('0 * * * *', async () => {
      const count = await safety.checkSOSFollowUp(safetyWhatsApp);
      if (count > 0) console.log(`[Safety Cron] SOS follow-up sent to ${count} workers.`);
    });

    console.log('🛡️  Agent 3: Safety Guardian cron jobs scheduled');
  } else {
    console.warn('⚠️  MongoDB not connected — session persistence disabled');
  }
  console.log(`🚀 Civic Voice Assistant running on port ${PORT}`);
  console.log(`📞 Voice webhook: http://localhost:${PORT}/voice`);
  console.log(`💚 Health check: http://localhost:${PORT}/health`);
  console.log(`📊 Active calls monitor: http://localhost:${PORT}/admin/active-calls`);
  console.log(`🏛️  Modules: Worker Registration | Daily Log | Dispute | Summary | Entitlement`);
  console.log(`👷 Worker IVR: http://localhost:${PORT}/worker`);
  console.log(`💬 SMS/WhatsApp webhook: http://localhost:${PORT}/sms`);
  console.log(`🪪 Verify page: http://localhost:${PORT}/verify/<address>`);
  console.log(`📱 QR Code: http://localhost:${PORT}/qr/<address>`);
  console.log(`🔍 Agent1 (Kaam Dhundo): Job Finder for workers & contractors via WhatsApp`);
  console.log(`⚖️  Agent4 (Haq & Shikayat): Rights Advocate — complaints, rights info, union notification`);

  // Initialise blockchain connection
  if (blockchain.init()) {
    console.log(`⛓️  SwarajID blockchain connected — contract: ${blockchain.CONTRACT_ADDRESS}`);
  } else {
    console.warn('⚠️  Blockchain features disabled — check ETH_RPC_URL and RELAYER_PRIVATE_KEY in .env');
  }

  // Log environment check
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) {
    console.warn('⚠️  Warning: Twilio credentials not configured. Set TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN in .env file');
  }
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM signal received: closing HTTP server');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('SIGINT signal received: closing HTTP server');
  process.exit(0);
});

module.exports = app;
