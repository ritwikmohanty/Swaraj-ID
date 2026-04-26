/**
 * Verification & QR Code Routes
 *
 * /verify/:address  — Public HTML page showing on-chain Swaraj Score
 * /qr/:address      — Returns QR code PNG pointing to the verification page
 *
 * Workers share their QR code (sent via WhatsApp) so anyone can scan it
 * and instantly verify their blockchain-backed reputation score.
 */

const express = require('express');
const QRCode = require('qrcode');
const blockchain = require('../services/blockchainService');
const { generateVerificationCode, findWorkerByWalletAddress } = require('../services/workerService');

const router = express.Router();

// ── Helper: get base URL (ngrok or localhost) ────────────────────────

function getBaseUrl(req) {
  // Prefer ngrok URL from env, fallback to request host
  if (process.env.NGROK_URL) return process.env.NGROK_URL;
  return `${req.protocol}://${req.get('host')}`;
}

// ── Score tier helpers ───────────────────────────────────────────────

function getScoreTier(score) {
  if (score >= 800) return { label: 'Exceptional', labelHi: 'Anupam', color: '#10b981', emoji: '🌟', stars: '★★★★★' };
  if (score >= 700) return { label: 'Excellent', labelHi: 'Uttam', color: '#22c55e', emoji: '🏆', stars: '★★★★☆' };
  if (score >= 600) return { label: 'Good', labelHi: 'Accha', color: '#84cc16', emoji: '✅', stars: '★★★☆☆' };
  if (score >= 500) return { label: 'Standard', labelHi: 'Saamaanya', color: '#eab308', emoji: '📊', stars: '★★☆☆☆' };
  if (score >= 300) return { label: 'Developing', labelHi: 'Vikaassheel', color: '#f97316', emoji: '📈', stars: '★☆☆☆☆' };
  return { label: 'New', labelHi: 'Naya', color: '#ef4444', emoji: '🆕', stars: '☆☆☆☆☆' };
}

function getScoreBarWidth(score) {
  return Math.min(100, Math.max(2, (score / 1000) * 100));
}

// =====================================================================
// GET /verify/:address — Public verification page (HTML)
// =====================================================================

router.get('/verify/:address', async (req, res) => {
  const address = req.params.address;
  const etherscanUrl = `https://sepolia.etherscan.io/address/${blockchain.CONTRACT_ADDRESS}`;

  let profileData = null;
  let errorMsg = null;

  try {
    if (!blockchain.init()) {
      errorMsg = 'Blockchain connection unavailable';
    } else {
      const { ethers } = require('ethers');
      const provider = new ethers.JsonRpcProvider(process.env.ETH_RPC_URL);
      const contract = new ethers.Contract(blockchain.CONTRACT_ADDRESS, [
        "function getWorkerProfile(address) view returns (tuple(bool isRegistered, uint256 swarajScore, uint256 jobsCompleted, uint256 grievanceCount, uint256 lastUpdated, string segment))",
        "function getWageHistoryCount(address) view returns (uint256)",
        "function getSkillCount(address) view returns (uint256)"
      ], provider);

      const profile = await contract.getWorkerProfile(address);

      if (profile.isRegistered) {
        const wageCount = await contract.getWageHistoryCount(address);
        const skillCount = await contract.getSkillCount(address);
        profileData = {
          address,
          swarajScore: Number(profile.swarajScore),
          jobsCompleted: Number(profile.jobsCompleted),
          grievanceCount: Number(profile.grievanceCount),
          lastUpdated: Number(profile.lastUpdated),
          segment: profile.segment,
          wageProofs: Number(wageCount),
          skillCerts: Number(skillCount)
        };
      } else {
        errorMsg = 'Worker not found on blockchain';
      }
    }
  } catch (err) {
    console.error('[Verify] Error:', err.message);
    errorMsg = 'Error reading blockchain data';
  }

  // Build tier info
  const tier = profileData ? getScoreTier(profileData.swarajScore) : null;
  const barWidth = profileData ? getScoreBarWidth(profileData.swarajScore) : 0;
  const lastUpdate = profileData && profileData.lastUpdated > 0
    ? new Date(profileData.lastUpdated * 1000).toLocaleDateString('en-IN')
    : 'N/A';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Swaraj-ID Verification</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #0f172a 100%);
      min-height: 100vh;
      display: flex; align-items: center; justify-content: center;
      padding: 20px;
      color: #e2e8f0;
    }
    .card {
      background: rgba(30, 41, 59, 0.9);
      border: 1px solid rgba(99, 102, 241, 0.3);
      border-radius: 20px;
      padding: 32px;
      max-width: 420px;
      width: 100%;
      box-shadow: 0 0 40px rgba(99, 102, 241, 0.15);
    }
    .header {
      text-align: center;
      margin-bottom: 24px;
    }
    .header h1 {
      font-size: 22px;
      background: linear-gradient(90deg, #818cf8, #c084fc);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      margin-bottom: 4px;
    }
    .header .subtitle {
      font-size: 12px;
      color: #94a3b8;
      letter-spacing: 2px;
      text-transform: uppercase;
    }
    .verified-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid rgba(16, 185, 129, 0.4);
      border-radius: 20px;
      padding: 6px 14px;
      font-size: 13px;
      color: #34d399;
      margin: 12px 0;
    }
    .score-section { text-align: center; margin: 24px 0; }
    .score-circle {
      width: 130px; height: 130px;
      border-radius: 50%;
      border: 4px solid ${tier ? tier.color : '#64748b'};
      display: flex; flex-direction: column;
      align-items: center; justify-content: center;
      margin: 0 auto 12px;
      box-shadow: 0 0 30px ${tier ? tier.color + '33' : 'transparent'};
    }
    .score-number { font-size: 36px; font-weight: 800; color: ${tier ? tier.color : '#fff'}; }
    .score-max { font-size: 13px; color: #94a3b8; }
    .score-tier { font-size: 14px; font-weight: 600; color: ${tier ? tier.color : '#94a3b8'}; }
    .stars { font-size: 18px; letter-spacing: 3px; margin-top: 4px; color: #fbbf24; }
    .score-bar-bg {
      width: 100%; height: 8px; background: #334155;
      border-radius: 4px; margin-top: 12px; overflow: hidden;
    }
    .score-bar {
      height: 100%; border-radius: 4px;
      background: linear-gradient(90deg, #ef4444, #f97316, #eab308, #22c55e, #10b981);
      width: ${barWidth}%;
      transition: width 1s ease;
    }
    .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 20px 0; }
    .stat {
      background: rgba(51, 65, 85, 0.5);
      border-radius: 12px;
      padding: 14px;
      text-align: center;
    }
    .stat-value { font-size: 22px; font-weight: 700; color: #f8fafc; }
    .stat-label { font-size: 11px; color: #94a3b8; margin-top: 4px; text-transform: uppercase; letter-spacing: 1px; }
    .address-box {
      background: rgba(15, 23, 42, 0.6);
      border: 1px solid #334155;
      border-radius: 10px;
      padding: 12px;
      font-family: monospace;
      font-size: 11px;
      color: #94a3b8;
      word-break: break-all;
      text-align: center;
      margin-top: 16px;
    }
    .address-box .label { color: #64748b; font-size: 10px; margin-bottom: 4px; letter-spacing: 1px; }
    .footer {
      text-align: center;
      margin-top: 20px;
      font-size: 11px;
      color: #64748b;
    }
    .footer a { color: #818cf8; text-decoration: none; }
    .footer a:hover { text-decoration: underline; }
    .error-box {
      text-align: center;
      padding: 40px 20px;
      color: #f87171;
    }
    .error-box .icon { font-size: 48px; margin-bottom: 12px; }
    .segment-badge {
      display: inline-block;
      background: rgba(99, 102, 241, 0.15);
      border: 1px solid rgba(99, 102, 241, 0.3);
      border-radius: 8px;
      padding: 4px 12px;
      font-size: 12px;
      color: #a5b4fc;
      margin-top: 8px;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <h1>⛓️ Swaraj-ID</h1>
      <div class="subtitle">Blockchain Verified Identity</div>
    </div>

    ${profileData ? `
    <div style="text-align:center;">
      <div class="verified-badge">✅ Verified on Ethereum Sepolia</div>
      ${profileData.segment ? `<div class="segment-badge">🔨 ${profileData.segment}</div>` : ''}
    </div>

    <div class="score-section">
      <div class="score-circle">
        <div class="score-number">${profileData.swarajScore}</div>
        <div class="score-max">/ 1000</div>
      </div>
      <div class="score-tier">${tier.emoji} ${tier.label} (${tier.labelHi})</div>
      <div class="stars">${tier.stars}</div>
      <div class="score-bar-bg"><div class="score-bar"></div></div>
    </div>

    <div class="stats">
      <div class="stat">
        <div class="stat-value">${profileData.jobsCompleted}</div>
        <div class="stat-label">Jobs Done</div>
      </div>
      <div class="stat">
        <div class="stat-value">${profileData.wageProofs}</div>
        <div class="stat-label">Wage Proofs</div>
      </div>
      <div class="stat">
        <div class="stat-value">${profileData.skillCerts}</div>
        <div class="stat-label">Skills</div>
      </div>
      <div class="stat">
        <div class="stat-value">${profileData.grievanceCount}</div>
        <div class="stat-label">Grievances</div>
      </div>
    </div>

    <div class="address-box">
      <div class="label">WORKER WALLET ADDRESS</div>
      ${profileData.address}
    </div>

    <div class="footer">
      Last updated: ${lastUpdate}<br/>
      <a href="${etherscanUrl}" target="_blank">View Contract on Etherscan ↗</a>
    </div>
    <div style="text-align:center; margin-top:20px;">
      <button onclick="shareProof()" style="background:linear-gradient(90deg,#818cf8,#c084fc);color:#fff;border:none;padding:12px 24px;border-radius:12px;font-size:14px;font-weight:600;cursor:pointer;">Proof Share Karo</button>
      <div id="shareCode" style="margin-top:12px;font-family:monospace;font-size:18px;font-weight:700;letter-spacing:4px;color:#a5b4fc;display:none;"></div>
    </div>
    <script>
      function shareProof() {
        fetch('/verify/${profileData.address}/share', { method: 'POST' })
          .then(r=>r.json()).then(d=>{
            if(d.code) { document.getElementById('shareCode').textContent='Code: '+d.code; document.getElementById('shareCode').style.display='block'; }
          });
      }
    </script>
    ` : `
    <div class="error-box">
      <div class="icon">⚠️</div>
      <p>${errorMsg || 'Worker not found on blockchain'}</p>
      <p style="color:#94a3b8; margin-top:12px; font-size:12px;">
        This address may not be registered yet.<br/>
        Register via WhatsApp to get your Swaraj-ID.
      </p>
    </div>
    `}
  </div>
</body>
</html>`;

  res.type('html').send(html);
});

// =====================================================================
// POST /verify/:address/share — Generate 8-char code for contractor lookup
// =====================================================================

router.post('/verify/:address/share', async (req, res) => {
  const address = req.params.address;
  try {
    const worker = await findWorkerByWalletAddress(address);
    if (!worker) {
      return res.status(404).json({ error: 'Worker not found' });
    }
    const result = await generateVerificationCode(worker.workerId);
    if (!result) {
      return res.status(500).json({ error: 'Failed to generate code' });
    }
    res.json({ code: result.code, expiresAt: result.expiresAt });
  } catch (err) {
    console.error('[Verify] Share error:', err.message);
    res.status(500).json({ error: 'Failed to generate verification code' });
  }
});

// =====================================================================
// GET /qr/:address — QR Code Image (PNG)
// =====================================================================

router.get('/qr/:address', async (req, res) => {
  const address = req.params.address;
  const baseUrl = getBaseUrl(req);
  const verifyUrl = `${baseUrl}/verify/${address}`;

  try {
    const qrBuffer = await QRCode.toBuffer(verifyUrl, {
      type: 'png',
      width: 400,
      margin: 2,
      color: {
        dark: '#1e293b',
        light: '#f8fafc'
      },
      errorCorrectionLevel: 'M'
    });

    res.set({
      'Content-Type': 'image/png',
      'Content-Length': qrBuffer.length,
      'Cache-Control': 'public, max-age=3600'
    });
    res.send(qrBuffer);
  } catch (err) {
    console.error('[QR] Generation error:', err.message);
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

// =====================================================================
// GET /qr/phone/:phone — QR Code by phone number (convenience)
// =====================================================================

router.get('/qr/phone/:phone', async (req, res) => {
  const phone = req.params.phone;
  const address = blockchain.getAddressForPhone(phone);
  const baseUrl = getBaseUrl(req);
  const verifyUrl = `${baseUrl}/verify/${address}`;

  try {
    const qrBuffer = await QRCode.toBuffer(verifyUrl, {
      type: 'png',
      width: 400,
      margin: 2,
      color: {
        dark: '#1e293b',
        light: '#f8fafc'
      },
      errorCorrectionLevel: 'M'
    });

    res.set({
      'Content-Type': 'image/png',
      'Content-Length': qrBuffer.length,
      'Cache-Control': 'public, max-age=3600'
    });
    res.send(qrBuffer);
  } catch (err) {
    console.error('[QR] Generation error:', err.message);
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

module.exports = router;
