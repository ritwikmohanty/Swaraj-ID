/**
 * Fraud Detection Cron Job
 * Nightly scan for anomalous ratings
 * Rules:
 * (a) Same supervisor giving 99-100 to >20 workers in <5 min
 * (b) Same worker receiving multiple 100s in one day from different supervisors
 */

const Worker = require('../models/Worker');

const SUSPICIOUS_SCORE_MIN = 99;
const SUSPICIOUS_COUNT_THRESHOLD = 20;
const TIME_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

function getLast24h() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d;
}

async function runFraudDetection() {
  const since = getLast24h();
  const dateStr = since.toISOString().slice(0, 10);

  try {
    const workers = await Worker.find({
      'ratings.date': { $gte: dateStr },
      'ratings.0': { $exists: true }
    }).lean();

    const supervisorScores = new Map(); // supervisorPhone -> [{ workerId, score, ts }]
    const workerScores = new Map();    // workerId -> [{ supervisorPhone, score }]

    for (const w of workers) {
      for (const r of w.ratings || []) {
        if (r.date !== dateStr) continue;
        const score = r.skillScore;
        if (score < SUSPICIOUS_SCORE_MIN) continue;

        const sup = r.supervisorPhone || 'unknown';
        if (!supervisorScores.has(sup)) {
          supervisorScores.set(sup, []);
        }
        supervisorScores.get(sup).push({
          workerId: w.workerId,
          score,
          ts: r.createdAt ? new Date(r.createdAt).getTime() : Date.now()
        });

        if (!workerScores.has(w.workerId)) {
          workerScores.set(w.workerId, []);
        }
        workerScores.get(w.workerId).push({
          supervisorPhone: sup,
          score
        });
      }
    }

    let flaggedCount = 0;

    const ruleA = new Map(); // workerId -> { sup }
    const ruleB = new Set(); // workerIds

    // Rule (a): Same supervisor, 99-100, >20 workers in 5 min
    for (const [sup, entries] of supervisorScores.entries()) {
      if (entries.length < SUSPICIOUS_COUNT_THRESHOLD) continue;
      const byTime = [...entries].sort((a, b) => a.ts - b.ts);
      for (let i = 0; i <= byTime.length - SUSPICIOUS_COUNT_THRESHOLD; i++) {
        const window = byTime.slice(i, i + SUSPICIOUS_COUNT_THRESHOLD);
        const span = window[window.length - 1].ts - window[0].ts;
        if (span <= TIME_WINDOW_MS) {
          for (const e of window) {
            ruleA.set(e.workerId, { sup });
          }
          break;
        }
      }
    }

    // Rule (b): Same worker, multiple 100s from different supervisors
    for (const [workerId, entries] of workerScores.entries()) {
      const hundreds = entries.filter(e => e.score >= 100);
      const supervisors = new Set(hundreds.map(e => e.supervisorPhone));
      if (hundreds.length >= 3 && supervisors.size >= 2) {
        ruleB.add(workerId);
      }
    }

    for (const [workerId, { sup }] of ruleA) {
      const worker = await Worker.findOne({ workerId });
      if (worker && worker.ratings) {
        let modified = false;
        for (let i = 0; i < worker.ratings.length; i++) {
          const r = worker.ratings[i];
          if (r.date === dateStr && r.supervisorPhone === sup && r.skillScore >= SUSPICIOUS_SCORE_MIN) {
            worker.ratings[i].flagged = true;
            worker.ratings[i].flagReason = `Supervisor gave 99-100 to >${SUSPICIOUS_COUNT_THRESHOLD} workers in 5 min`;
            modified = true;
          }
        }
        if (modified) {
          worker.markModified('ratings');
          await worker.save();
          flaggedCount++;
        }
      }
    }

    for (const workerId of ruleB) {
      if (ruleA.has(workerId)) continue;
      const worker = await Worker.findOne({ workerId });
      if (worker && worker.ratings) {
        let modified = false;
        for (let i = 0; i < worker.ratings.length; i++) {
          const r = worker.ratings[i];
          if (r.date === dateStr && r.skillScore >= 100) {
            worker.ratings[i].flagged = true;
            worker.ratings[i].flagReason = 'Multiple perfect scores from different supervisors in one day';
            modified = true;
          }
        }
        if (modified) {
          worker.markModified('ratings');
          await worker.save();
          flaggedCount++;
        }
      }
    }

    if (flaggedCount > 0) {
      console.log(`[FraudDetection] Flagged ${flaggedCount} rating(s) for review`);
    }

    return { flagged: flaggedCount };
  } catch (err) {
    console.error('[FraudDetection] Error:', err.message);
    return { error: err.message };
  }
}

function scheduleFraudDetection() {
  const cron = require('node-cron');
  const schedule = process.env.FRAUD_CRON_SCHEDULE || '0 2 * * *'; // 2:00 AM daily
  cron.schedule(schedule, async () => {
    console.log('[FraudDetection] Running nightly scan...');
    const result = await runFraudDetection();
    console.log('[FraudDetection] Done:', result);
  });
  console.log('[FraudDetection] Scheduled:', schedule);
}

module.exports = {
  runFraudDetection,
  scheduleFraudDetection
};
