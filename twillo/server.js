/**
 * Civic Voice Assistant Server
 * Voice-Based Civic Operating System for Maharashtra's Informal Citizens
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const voiceRouter = require('./routes/voice');
const workerRouter = require('./routes/worker');
const messageRouter = require('./routes/message');
const { getAllActiveCalls } = require('./services/conversationState');
const { logCall, logError } = require('./utils/logger');

const mongoose = require('mongoose');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public')); // Serve PDFs and static assets

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Civic Voice Assistant',
    timestamp: new Date().toISOString(),
    activeCalls: getAllActiveCalls().length
  });
});

// Admin Dashboard UI
app.get('/admin', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Civic Voice - Admin Dashboard</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 20px; background: #f0f2f5; color: #333; }
        .container { max-width: 1200px; margin: 0 auto; }
        h1 { color: #1a73e8; border-bottom: 2px solid #e0e0e0; padding-bottom: 10px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(350px, 1fr)); gap: 20px; margin-top: 20px; }
        .card { background: white; border-radius: 8px; padding: 20px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        h2 { margin-top: 0; color: #5f6368; font-size: 1.2rem; display: flex; justify-content: space-between; align-items: center; }
        .badge { background: #e8f0fe; color: #1a73e8; padding: 2px 8px; border-radius: 12px; font-size: 0.9rem; }
        ul { list-style: none; padding: 0; margin: 0; }
        li { padding: 10px 0; border-bottom: 1px solid #eee; }
        li:last-child { border-bottom: none; }
        .phone { font-weight: bold; color: #202124; }
        .meta { font-size: 0.85rem; color: #5f6368; margin-top: 4px; display: block; }
        .tag { background: #fce8e6; color: #c5221f; padding: 2px 6px; border-radius: 4px; font-size: 0.8rem; margin-right: 4px; }
        .tag-green { background: #e6f4ea; color: #137333; }
      </style>
      <script>
        async function loadData() {
          const [callsRes, workersRes, disputesRes] = await Promise.all([
            fetch('/admin/active-calls'),
            fetch('/admin/workers'),
            fetch('/admin/disputes')
          ]);
          
          const calls = await callsRes.json();
          const workers = await workersRes.json();
          const disputes = await disputesRes.json();
          
          document.getElementById('calls-count').innerText = calls.count;
          document.getElementById('calls-list').innerHTML = calls.calls.length === 0 ? '<li>No active calls</li>' : 
            calls.calls.map(c => \`<li>
              <span class="phone">\${c.callerNumber || c.context?.from || 'Unknown'}</span>
              <span class="meta">Duration: \${c.duration}s | Status: \${c.workerFlow ? c.workerFlow + ' (Step ' + c.workerStep + ')' : 'Main Menu'}</span>
            </li>\`).join('');
            
          document.getElementById('workers-count').innerText = workers.count;
          document.getElementById('workers-list').innerHTML = workers.workers.length === 0 ? '<li>No workers registered</li>' : 
            workers.workers.map(w => \`<li>
              <span class="phone">\${w.name} (\${w.workerId})</span>
              <span class="meta">\${w.phone} | \${w.city} | \${w.workTypeLabel}</span>
              <span class="meta"><span class="tag tag-green">Earned: ₹\${w.totalEarnings}</span> <span class="tag">Dues: ₹\${w.pendingDues}</span></span>
            </li>\`).join('');
            
          document.getElementById('disputes-count').innerText = disputes.count;
          document.getElementById('disputes-list').innerHTML = disputes.disputes.length === 0 ? '<li>No open disputes</li>' : 
            disputes.disputes.map(d => \`<li>
              <span class="phone">\${d.workerName} (Worker ID: \${d.workerId})</span>
              <span class="meta">Employer: \${d.employerName}</span>
              <span class="meta"><span class="tag">Due: ₹\${d.totalDue} (\${d.unpaidDays} days)</span></span>
            </li>\`).join('');
        }
        
        setInterval(loadData, 2000);
        window.onload = loadData;
      </script>
    </head>
    <body>
      <div class="container">
        <h1>Civic Voice - Admin Dashboard</h1>
        <div class="grid">
          <div class="card">
            <h2>Active/Recent Calls <span class="badge" id="calls-count">0</span></h2>
            <ul id="calls-list">Loading...</ul>
          </div>
          <div class="card">
            <h2>Registered Workers <span class="badge" id="workers-count">0</span></h2>
            <ul id="workers-list">Loading...</ul>
          </div>
          <div class="card">
            <h2>Open Wage Disputes <span class="badge" id="disputes-count">0</span></h2>
            <ul id="disputes-list">Loading...</ul>
          </div>
        </div>
      </div>
    </body>
    </html>
  `);
});

// Voice webhook routes (includes Skill Builder)
app.use('/voice', voiceRouter);

// Worker IVR routes (Mazdoor Sahayata)
app.use('/worker', workerRouter);

// SMS / WhatsApp messaging webhook (text + voice notes)
app.use('/sms', messageRouter);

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

// Worker admin endpoints
const workerService = require('./services/workerService');

app.get('/admin/workers', async (req, res) => {
  try {
    const workers = await workerService.getAllWorkers();
    res.json({ success: true, count: workers.length, workers });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch workers' });
  }
});

app.get('/admin/workers/:id', async (req, res) => {
  try {
    const worker = await workerService.getWorkerById(req.params.id);
    if (!worker) return res.status(404).json({ success: false, error: 'Worker not found' });
    res.json({ success: true, worker });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch worker' });
  }
});

app.get('/admin/disputes', async (req, res) => {
  try {
    const disputes = await workerService.getOpenDisputes();
    res.json({ success: true, count: disputes.length, disputes });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch disputes' });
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
app.listen(PORT, () => {
  console.log(`🚀 Civic Voice Assistant running on port ${PORT}`);
  console.log(`📞 Voice webhook: http://localhost:${PORT}/voice`);
  console.log(`💚 Health check: http://localhost:${PORT}/health`);
  console.log(`📊 Active calls monitor: http://localhost:${PORT}/admin/active-calls`);
  console.log(`🏛️  Modules: Worker Registration | Daily Log | Dispute | Summary | Entitlement`);

  // Connect to MongoDB
  const mongoURI = process.env.MONGODB_URI || 'mongodb://localhost:27017/civic_voice_worker';
  mongoose.connect(mongoURI)
    .then(() => console.log('🍃 MongoDB connected seamlessly!'))
    .catch(err => console.error('❌ MongoDB connection error:', err));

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
