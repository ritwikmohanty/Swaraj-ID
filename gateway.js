/**
 * Gateway Proxy Server
 * 
 * Single entry point (port 3000) exposed via ngrok.
 * Routes requests to:
 *   - IVR Server (twillo)  → localhost:3003
 *   - WhatsApp Server      → localhost:3002
 * 
 * Route mapping:
 *   /voice/*      → IVR (Twilio voice webhooks)
 *   /worker/*     → IVR (Worker IVR module)
 *   /grievance/*  → IVR (Labour Union grievance API)
 *   /admin/*      → IVR (Admin dashboard)
 *   /sms/*        → WhatsApp (Twilio messaging webhook)
 *   /verify/*     → WhatsApp (Blockchain verification)
 *   /qr/*         → WhatsApp (QR code generation)
 *   /contractor/* → WhatsApp (Contractor dashboard)
 *   /internal/*   → WhatsApp (Cross-server event receiver)
 */

const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const cors = require('cors');

const app = express();
const GATEWAY_PORT = 3000;
const IVR_PORT = 3003;
const WHATSAPP_PORT = 3002;

const IVR_TARGET = `http://localhost:${IVR_PORT}`;
const WHATSAPP_TARGET = `http://localhost:${WHATSAPP_PORT}`;

app.use(cors());

// ── Log ALL incoming requests so you can see if Twilio hits the gateway ──
app.use((req, res, next) => {
  console.log(`[Gateway] ← ${req.method} ${req.originalUrl} from ${req.ip}`);
  next();
});

// ── Proxy Options Builder ───────────────────────────────────────────
function proxyTo(target, label) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    // Preserve the original URL path — don't let Express strip the mount prefix
    prependPath: true,
    on: {
      proxyReq: (proxyReq, req) => {
        // Reconstruct the full original URL so the downstream server sees the real path
        // Express strips the mount prefix (e.g. /internal/event → /event), so we restore it
        if (req.originalUrl && req.originalUrl !== req.url) {
          proxyReq.path = req.originalUrl;
        }
        console.log(`[Gateway] → Proxying to ${label}: ${req.method} ${proxyReq.path}`);
        // If body was already parsed by express, re-stream it
        if (req.body && Object.keys(req.body).length > 0) {
          const contentType = req.headers['content-type'] || '';
          let bodyData;
          if (contentType.includes('application/json')) {
            bodyData = JSON.stringify(req.body);
            proxyReq.setHeader('Content-Type', 'application/json');
          } else {
            bodyData = new URLSearchParams(req.body).toString();
            proxyReq.setHeader('Content-Type', 'application/x-www-form-urlencoded');
          }
          proxyReq.setHeader('Content-Length', Buffer.byteLength(bodyData));
          proxyReq.write(bodyData);
        }
      },
      proxyRes: (proxyRes, req) => {
        console.log(`[Gateway] ✓ ${label} responded ${proxyRes.statusCode} for ${req.method} ${req.originalUrl}`);
      },
      error: (err, req, res) => {
        console.error(`[Gateway] ✗ Proxy error → ${label}:`, err.message);
        if (res && !res.headersSent) {
          res.status(502).json({ error: `${label} server unavailable` });
        }
      }
    }
  });
}

// ── Route to WhatsApp Server (port 3002) ────────────────────────────
// The whatsapp server now handles all Twilio Voice logic
app.use('/voice', proxyTo(WHATSAPP_TARGET, 'WhatsApp'));
app.use('/worker', proxyTo(WHATSAPP_TARGET, 'WhatsApp'));
app.use('/sms', proxyTo(WHATSAPP_TARGET, 'WhatsApp'));
app.use('/verify', proxyTo(WHATSAPP_TARGET, 'WhatsApp'));
app.use('/qr', proxyTo(WHATSAPP_TARGET, 'WhatsApp'));
app.use('/contractor', proxyTo(WHATSAPP_TARGET, 'WhatsApp'));
app.use('/internal', proxyTo(WHATSAPP_TARGET, 'WhatsApp'));

// ── Route to IVR Server (Legacy, mostly disabled) ───────────────────
app.use('/grievance', proxyTo(IVR_TARGET, 'IVR'));
app.use('/admin', proxyTo(WHATSAPP_TARGET, 'WhatsApp'));

// ── Gateway Health Check ────────────────────────────────────────────
app.get('/health', async (req, res) => {
  const check = async (url, name) => {
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(2000) });
      const data = await resp.json();
      return { name, status: 'up', ...data };
    } catch {
      return { name, status: 'down' };
    }
  };

  const [ivr, wa] = await Promise.all([
    check(`${IVR_TARGET}/health`, 'IVR Server'),
    check(`${WHATSAPP_TARGET}/health`, 'WhatsApp Server')
  ]);

  res.json({
    gateway: 'ok',
    port: GATEWAY_PORT,
    timestamp: new Date().toISOString(),
    servers: { ivr, whatsapp: wa }
  });
});

// ── Root Info ───────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    service: 'Civic Voice Platform — Gateway',
    version: '2.0.0',
    gateway_port: GATEWAY_PORT,
    routing: {
      whatsapp: { port: WHATSAPP_PORT, paths: ['/voice/*', '/worker/*', '/sms/*', '/verify/*', '/qr/*', '/contractor/*', '/internal/*', '/admin/*'] },
      legacy_ivr: { port: IVR_PORT, paths: ['/grievance/*'] }
    }
  });
});

// ── Start ───────────────────────────────────────────────────────────
app.listen(GATEWAY_PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║       🌉 Civic Voice Platform — Gateway             ║');
  console.log('╠══════════════════════════════════════════════════════╣');
  console.log(`║  Gateway     → http://localhost:${GATEWAY_PORT}                 ║`);
  console.log(`║  IVR Server  → http://localhost:${IVR_PORT}  (twillo)          ║`);
  console.log(`║  WA Server   → http://localhost:${WHATSAPP_PORT}  (whatsapp)        ║`);
  console.log('╠══════════════════════════════════════════════════════╣');
  console.log('║  WA Routes:   /voice  /worker  /sms  /verify  /qr  /contractor      ║');
  console.log('║  Bridge:      /internal (cross-server events)       ║');
  console.log('╚══════════════════════════════════════════════════════╝');
  console.log('');
  console.log('Point ngrok to port 3000:  ngrok http 3000');
});
