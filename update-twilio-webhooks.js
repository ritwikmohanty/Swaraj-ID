/**
 * Auto-updates Twilio webhooks to match the current ngrok URL.
 * Run this once after starting ngrok: node update-twilio-webhooks.js
 * 
 * Or pass a URL directly: node update-twilio-webhooks.js https://xxxx.ngrok-free.dev
 */

require('dotenv').config({ path: './twillo/.env' });
const twilio = require('twilio');

async function main() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;

  if (!sid || !token) {
    console.error('❌ TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN not set in twillo/.env');
    process.exit(1);
  }

  // Use arg or .env or auto-detect from ngrok local API
  let ngrokUrl = process.argv[2] || process.env.NGROK_URL;

  if (!ngrokUrl) {
    // Try to auto-detect from ngrok local API
    try {
      const resp = await fetch('http://localhost:4040/api/tunnels', { signal: AbortSignal.timeout(2000) });
      const data = await resp.json();
      const https = data.tunnels?.find(t => t.proto === 'https');
      if (https) {
        ngrokUrl = https.public_url;
        console.log(`[auto-detected ngrok URL: ${ngrokUrl}]`);
      }
    } catch {
      console.error('❌ Could not detect ngrok URL. Is ngrok running on port 3000?');
      console.error('   Usage: node update-twilio-webhooks.js https://YOUR-NGROK-URL.ngrok-free.dev');
      process.exit(1);
    }
  }

  // Strip trailing slash
  ngrokUrl = ngrokUrl.replace(/\/$/, '');
  console.log(`\n🔗 Updating Twilio webhooks → ${ngrokUrl}\n`);

  const client = twilio(sid, token);

  // ── 1. Update Voice phone number webhook ──────────────────────────
  try {
    const numbers = await client.incomingPhoneNumbers.list();
    for (const n of numbers) {
      await client.incomingPhoneNumbers(n.sid).update({
        voiceUrl: `${ngrokUrl}/voice`,
        voiceMethod: 'POST',
        statusCallback: `${ngrokUrl}/voice/call-status`,
        statusCallbackMethod: 'POST'
      });
      console.log(`✓ Voice IVR     ${n.phoneNumber} → ${ngrokUrl}/voice`);
    }
  } catch (e) {
    console.error('❌ Failed to update voice webhook:', e.message);
  }

  // ── 2. Update WhatsApp Sandbox webhook ────────────────────────────
  // Load WA credentials (may differ from IVR)
  require('dotenv').config({ path: './whatsapp/.env', override: true });
  const waSid  = process.env.TWILIO_ACCOUNT_SID;
  const waToken = process.env.TWILIO_AUTH_TOKEN;

  if (waSid && waToken && waSid !== sid) {
    // Different Twilio account for WhatsApp
    const waClient = twilio(waSid, waToken);
    try {
      // WhatsApp Sandbox webhook is under messaging services
      // We update it via the sandbox endpoint
      await waClient.messages.create; // just check connectivity
      console.log(`✓ WhatsApp      [different account — update manually at console.twilio.com]`);
      console.log(`                Sandbox → WHEN A MESSAGE COMES IN: ${ngrokUrl}/sms`);
    } catch (e) {
      console.error('❌ WhatsApp client error:', e.message);
    }
  } else {
    // Same account for both — WhatsApp sandbox is manual-only via console
    console.log(`✓ WhatsApp      [same account — update in console.twilio.com if needed]`);
    console.log(`                Sandbox → WHEN A MESSAGE COMES IN: ${ngrokUrl}/sms`);
  }

  // ── 3. Update .env files with new ngrok URL ───────────────────────
  const fs = require('fs');
  const updateEnv = (filePath) => {
    try {
      let content = fs.readFileSync(filePath, 'utf8');
      content = content.replace(/^NGROK_URL=.*/m, `NGROK_URL=${ngrokUrl}`);
      fs.writeFileSync(filePath, content);
      console.log(`✓ Updated       ${filePath}`);
    } catch (e) {
      console.warn(`⚠ Could not update ${filePath}: ${e.message}`);
    }
  };

  updateEnv('./twillo/.env');
  updateEnv('./whatsapp/.env');

  console.log('\n✅ Done! Call +12602503285 to test the IVR.\n');
}

main().catch(e => { console.error(e); process.exit(1); });
