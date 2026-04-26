/**
 * Contractor API Routes
 * Leaderboard, demand posting, fairness queue allocation, job roster
 */

const express = require('express');
const twilio = require('twilio');
const Worker = require('../models/Worker');
const Job = require('../models/Job');
const blockchain = require('../services/blockchainService');

const router = express.Router();
router.use(express.json());

// Simple API key auth (optional, for later)
const CONTRACTOR_API_KEY = process.env.CONTRACTOR_API_KEY;

function authOptional(req, res, next) {
  if (CONTRACTOR_API_KEY && req.headers['x-api-key'] !== CONTRACTOR_API_KEY) {
    // Allow for now - can enforce later
  }
  next();
}

router.use(authOptional);

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// =====================================================================
// GET /contractor/workers — Leaderboard by city
// =====================================================================

router.get('/workers', async (req, res) => {
  try {
    const city = (req.query.city || '').trim();
    const skill = (req.query.skill || '').trim();
    const limit = Math.min(100, parseInt(req.query.limit || '50', 10));

    const query = {};
    if (city) query.city = new RegExp(city, 'i');
    if (skill) {
      query['ratings.skillTag'] = new RegExp(skill, 'i');
    }

    const workers = await Worker.find(query)
      .sort({ lastJobDate: 1, swarajScore: -1 }) // Fairness: least recently worked first
      .limit(limit)
      .lean();

    const results = [];
    for (const w of workers) {
      let score = w.swarajScore || 500;
      try {
        const profile = await blockchain.getOnChainProfile(w.phone);
        if (profile) score = profile.swarajScore;
      } catch (_) {}
      const ratings = w.ratings || [];
      const topRating = ratings.reduce((a, b) => (a.skillScore > b.skillScore ? a : b), ratings[0] || {});
      results.push({
        workerId: w.workerId,
        name: w.name,
        city: w.city,
        phone: w.phone,
        swarajScore: score,
        topSkill: topRating?.skillTag || 'General',
        avgSkillScore: ratings.length ? Math.round(ratings.reduce((s, r) => s + (r.skillScore || 0), 0) / ratings.length) : 0,
        lastJobDate: w.lastJobDate,
        jobsCompleted: ratings.length
      });
    }

    res.json({ success: true, workers: results });
  } catch (err) {
    console.error('[Contractor] workers error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// =====================================================================
// POST /contractor/demand — Create demand, allocate workers, send WhatsApp
// =====================================================================

router.post('/demand', async (req, res) => {
  try {
    const { city, skill, count, budget } = req.body;
    if (!city || !skill || count == null || count < 1) {
      return res.status(400).json({ error: 'city, skill, count required' });
    }

    const jobDate = todayStr();
    const skillRegex = new RegExp(skill, 'i');

    const workers = await Worker.find({
      city: new RegExp(city, 'i'),
      $or: [
        { 'ratings.skillTag': skillRegex },
        { workType: skillRegex }
      ]
    })
      .sort({ lastJobDate: 1, swarajScore: -1 })
      .limit(parseInt(count, 10) * 2)
      .lean();

    const selected = workers.slice(0, parseInt(count, 10)).map(w => ({
      workerId: w.workerId,
      phone: w.phone,
      name: w.name,
      status: 'pending'
    }));

    const job = await Job.create({
      contractorId: req.body.contractorId || 'default',
      city,
      skill,
      budget: budget || 0,
      count: selected.length,
      workers: selected,
      status: 'active',
      jobDate
    });

    const fromNum = process.env.TWILIO_WHATSAPP_NUMBER || process.env.TWILIO_PHONE_NUMBER;
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const baseUrl = process.env.NGROK_URL || process.env.BASE_URL || 'https://swaraj.id';

    if (accountSid && authToken && fromNum) {
      const client = twilio(accountSid, authToken);
      const from = fromNum.startsWith('whatsapp') ? fromNum : `whatsapp:${fromNum}`;
      for (const w of selected) {
        const to = w.phone.startsWith('+') ? w.phone : `+91${w.phone.replace(/\D/g, '').slice(-10)}`;
        const msg = `Naukri Alert! ${city} mein kal subah 8 baje ${skill} ka kaam hai. Rate: Rs ${budget || 'tbc'}/din. Jaane ke liye YES bhejein.`;
        client.messages.create({
          body: msg,
          from,
          to: `whatsapp:${to}`
        }).catch(e => console.error('[Contractor] WhatsApp error:', e.message));
      }
    }

    res.json({
      success: true,
      jobId: job._id,
      allocated: selected.length,
      workers: selected
    });
  } catch (err) {
    console.error('[Contractor] demand error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// =====================================================================
// GET /contractor/jobs — List jobs
// =====================================================================

router.get('/jobs', async (req, res) => {
  try {
    const jobs = await Job.find({})
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ success: true, jobs });
  } catch (err) {
    console.error('[Contractor] jobs error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// =====================================================================
// GET /contractor — Dashboard HTML
// =====================================================================

router.get('/', (req, res) => {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Contractor Dashboard - Swaraj-ID</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0; min-height: 100vh; padding: 24px; }
    h1 { font-size: 24px; margin-bottom: 24px; color: #a5b4fc; }
    .card { background: #1e293b; border-radius: 12px; padding: 20px; margin-bottom: 20px; border: 1px solid #334155; }
    .card h2 { font-size: 16px; margin-bottom: 12px; color: #94a3b8; }
    input, select, button { padding: 10px 14px; border-radius: 8px; border: 1px solid #475569; background: #0f172a; color: #e2e8f0; margin-right: 8px; margin-bottom: 8px; }
    button { background: linear-gradient(90deg,#6366f1,#8b5cf6); cursor: pointer; border: none; font-weight: 600; }
    button:hover { opacity: 0.9; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 10px; text-align: left; border-bottom: 1px solid #334155; }
    th { color: #94a3b8; font-weight: 500; }
    #workers tbody tr:hover { background: #334155; }
    #result { margin-top: 12px; padding: 12px; background: #0f172a; border-radius: 8px; font-family: monospace; font-size: 12px; }
    .success { color: #34d399; }
    .error { color: #f87171; }
  </style>
</head>
<body>
  <h1>Contractor Dashboard — Swaraj-ID</h1>

  <div class="card">
    <h2>Leaderboard</h2>
    <input type="text" id="cityFilter" placeholder="City" value="Pune">
    <input type="text" id="skillFilter" placeholder="Skill">
    <button onclick="loadWorkers()">Load Workers</button>
    <div id="workersWrap" style="margin-top:12px;overflow-x:auto;">
      <table id="workers">
        <thead><tr><th>Name</th><th>City</th><th>Skill</th><th>Score</th><th>Last Job</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
  </div>

  <div class="card">
    <h2>Post Demand</h2>
    <input type="text" id="demCity" placeholder="City" value="Pune">
    <input type="text" id="demSkill" placeholder="Skill" value="Concrete Pouring">
    <input type="number" id="demCount" placeholder="Count" value="5" min="1">
    <input type="number" id="demBudget" placeholder="Budget (Rs/day)" value="1000">
    <button onclick="postDemand()">Allocate & Notify</button>
    <div id="demandResult"></div>
  </div>

  <div class="card">
    <h2>Recent Jobs</h2>
    <button onclick="loadJobs()">Refresh</button>
    <div id="jobsList" style="margin-top:12px;"></div>
  </div>

  <script>
    const API = '${baseUrl}/contractor';
    async function loadWorkers() {
      const city = document.getElementById('cityFilter').value;
      const skill = document.getElementById('skillFilter').value;
      const q = new URLSearchParams({ city, skill });
      const r = await fetch('/contractor/workers?' + q);
      const d = await r.json();
      const tbody = document.querySelector('#workers tbody');
      tbody.innerHTML = '';
      (d.workers || []).forEach(w => {
        tbody.innerHTML += '<tr><td>' + w.name + '</td><td>' + w.city + '</td><td>' + w.topSkill + '</td><td>' + w.swarajScore + '</td><td>' + (w.lastJobDate ? new Date(w.lastJobDate).toLocaleDateString() : 'Never') + '</td></tr>';
      });
    }
    async function postDemand() {
      const city = document.getElementById('demCity').value;
      const skill = document.getElementById('demSkill').value;
      const count = document.getElementById('demCount').value;
      const budget = document.getElementById('demBudget').value;
      const r = await fetch('/contractor/demand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city, skill, count: parseInt(count), budget: parseInt(budget) })
      });
      const d = await r.json();
      const el = document.getElementById('demandResult');
      el.innerHTML = '<pre class="' + (d.success ? 'success' : 'error') + '">' + JSON.stringify(d, null, 2) + '</pre>';
      if (d.success) loadJobs();
    }
    async function loadJobs() {
      const r = await fetch('/contractor/jobs');
      const d = await r.json();
      const el = document.getElementById('jobsList');
      el.innerHTML = (d.jobs || []).map(j => '<div style="padding:8px;border-bottom:1px solid #334155;">' + j.city + ' - ' + j.skill + ' - ' + j.workers.length + ' workers - ' + j.status + '</div>').join('');
    }
    loadWorkers();
    loadJobs();
  </script>
</body>
</html>`;
  res.type('html').send(html);
});

module.exports = router;
