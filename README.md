# Swaraj-ID — Voice-First Labour Rights Platform

> **"Every worker deserves a professional history."**
>
> One WhatsApp number. One toll-free call. Five AI agents. 450 million informal workers covered.

India's 450M+ informal workers — construction mazdoors, domestic helpers, gig workers — have **no digital trail** of their labour. They can't prove hours worked, can't dispute unpaid wages, and don't know which government welfare schemes they qualify for. Swaraj-ID changes that with a voice-first AI platform that works on a ₹3,000 Android phone or any feature phone, in Hindi, Marathi, and Bhojpuri — no app, no forms, no literacy required.

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [The 5 AI Agents](#the-5-ai-agents)
- [Repository Structure](#repository-structure)
- [Tech Stack](#tech-stack)
- [Services & Ports](#services--ports)
- [Blockchain — SwarajID.sol](#blockchain--swarajidsol)
- [Swaraj Score](#swaraj-score)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Frontend](#frontend)

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                  Worker's Phone                          │
│  WhatsApp voice note / text  |  Toll-free IVR call       │
└────────────────┬────────────────────────┬────────────────┘
                 │                        │
         ┌───────▼──────┐        ┌────────▼───────┐
         │  WhatsApp    │        │   Twilio IVR   │
         │  Server      │        │   Server       │
         │  :3001       │        │   :3003        │
         └───────┬──────┘        └────────┬───────┘
                 │                        │
         ┌───────▼────────────────────────▼───────┐
         │           Gateway Proxy  :3000          │
         │   (single ngrok tunnel → Twilio)        │
         └───────────────────┬─────────────────────┘
                             │
              ┌──────────────┼──────────────┐
              │              │              │
      ┌───────▼──────┐ ┌─────▼──────┐ ┌───▼──────────────┐
      │  Groq LLM    │ │  MongoDB   │ │  Ethereum         │
      │  Llama 3.3   │ │  (Worker,  │ │  Sepolia          │
      │  70B         │ │  Grievance,│ │  SwarajID.sol     │
      └──────────────┘ │  Dispute,  │ └──────────────────┘
                       │  Safety,   │
                       │  Session)  │
                       └────────────┘
```

**Gateway** (`gateway.js`, port 3000) is the single public entry point exposed via ngrok. It reverse-proxies inbound Twilio webhooks to the correct backend service based on path prefix.

---

## The 5 AI Agents

All agents run on **Groq Llama 3.3 70B Versatile** — zero static/hardcoded replies for worker flows.

| # | Agent | Hindi Trigger | What It Does |
|---|-------|---------------|--------------|
| 1 | **Job Finder** | *"Kaam chahiye"* | Skill-matched job alerts, daily work logging (hours × rate), monthly earnings summary |
| 2 | **Wage Protector** | *"Paisa nahi mila"* | Logs unpaid days, cross-references ledger, generates dispute draft (DSP-XXXXXX), SMS/WhatsApp notice to employer |
| 3 | **Safety Guardian** | *"Help / Khatra"* | Heat-stress alerts (OpenWeatherMap), SOS broadcast to Toli, BOCW accident claim auto-fill, PPE checklist, anonymous hazard reporting |
| 4 | **Rights Advocate** | *"Mera haq"* | 60-second voice lessons on 2025 Labour Codes, scheme eligibility (PMAY, e-Shram, PDS, health), RTI/grievance filing, collective complaint mode |
| 5 | **Skill Builder** | *"Naya kaam seekhna hai"* | Skill assessment, Masonry/Carpentry/Driving certifications, on-chain SkillCert NFT, job-match after upgrade |

---

## Repository Structure

```
AfterMath_-whoami_Civic/
│
├── gateway.js                   # Reverse-proxy gateway (port 3000)
├── package.json                 # Root — runs gateway + all servers via concurrently
├── SwarajID.sol                 # Ethereum smart contract (Solidity 0.8.19)
├── update-twilio-webhooks.js    # Auto-updates ngrok URL in Twilio console
├── simulate_bridge_test.js      # Integration test — IVR → WhatsApp event bridge
│
├── whatsapp/                    # WhatsApp server (port 3001)
│   ├── server.js
│   ├── config/db.js             # MongoDB connection (Mongoose)
│   ├── models/
│   │   ├── Worker.js            # Core worker profile + ledger + ratings
│   │   ├── Dispute.js           # Wage dispute cases
│   │   ├── Grievance.js         # Labour rights grievances
│   │   ├── SafetyEvent.js       # Site incident records
│   │   ├── Session.js           # WhatsApp conversation sessions
│   │   ├── Toli.js              # Worker groups / gangs
│   │   └── Job.js               # Posted job listings
│   ├── routes/
│   │   ├── message.js           # /sms — WhatsApp webhook (all 5 agents)
│   │   ├── worker.js            # /worker — REST CRUD for worker profiles
│   │   ├── voice.js             # /voice — Twilio Voice webhook (redirects to IVR)
│   │   ├── supervisorVoice.js   # /voice/supervisor — Supervisor rating IVR
│   │   ├── verify.js            # /verify/:address — public blockchain verification page
│   │   ├── contractor.js        # /contractor — Contractor hiring dashboard
│   │   └── internal.js          # /internal — Cross-server event bridge (from IVR)
│   ├── services/
│   │   ├── blockchainService.js # SwarajID.sol relayer (ethers.js, Sepolia)
│   │   ├── groqService.js       # Groq Llama 3.3 70B client
│   │   ├── workerGroqService.js # Worker-specific AI flows (all 5 agents)
│   │   ├── safetyGuardianService.js # Agent 3 — full 15-feature safety engine
│   │   ├── workerService.js     # DB operations for workers
│   │   ├── conversationState.js # In-memory session state manager
│   │   ├── messageState.js      # WhatsApp conversation state machine
│   │   ├── intentRecognition.js # NLU — classifies Hindi/English intent
│   │   ├── responseGenerator.js # Formats TwiML / WA responses
│   │   ├── caseGenerator.js     # Auto-generates case IDs + PDFs
│   │   ├── pdfGenerator.js      # BOCW claim + dispute PDF generation (PDFKit)
│   │   └── transcriptionService.js # Twilio audio → Groq Whisper transcript
│   └── jobs/
│       └── fraudDetection.js    # Nightly cron — flags anomalous supervisor ratings
│
├── twillo/                      # IVR server (port 3003)
│   ├── server.js
│   ├── routes/
│   │   ├── voice.js             # Civic IVR (Housing/Ration/BMC/Health/e-Shram)
│   │   ├── worker.js            # Worker IVR (Mazdoor Sahayata — Daily Logs)
│   │   ├── message.js           # SMS webhook
│   │   └── grievance.js         # Labour union grievance API
│   ├── services/                # Mirrors whatsapp/services (IVR-specific variants)
│   │   ├── groqService.js
│   │   ├── labourRightsService.js
│   │   ├── labourRightsGrievanceService.js
│   │   ├── skillBuilderService.js
│   │   └── ...
│   ├── models/                  # Mongoose models (Dispute, Grievance, Worker)
│   ├── data/                    # Static scheme data JSON files
│   │   ├── workers.json
│   │   ├── eshram_worker.json
│   │   ├── pds_ration.json
│   │   ├── sra_housing.json
│   │   ├── bmc_grievance.json
│   │   ├── health_pension.json
│   │   ├── worker_schemes.json
│   │   ├── labour_rights_grievance.json
│   │   └── labour_rights_insurance.json
│   └── utils/
│       ├── logger.js
│       └── twimlHelpers.js
│
└── frontend/                    # Next.js landing page
    ├── app/
    │   ├── page.tsx             # Main landing page (5 agents, how-it-works, impact)
    │   ├── layout.tsx
    │   └── globals.css
    └── package.json
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **AI / NLP** | Groq Llama 3.3 70B Versatile, LangChain |
| **Voice / SMS** | Twilio Voice (TwiML), Twilio Messaging (WhatsApp) |
| **Speech-to-Text** | Twilio STT + Groq Whisper (voice notes) |
| **Backend** | Node.js 18+, Express.js |
| **Database** | MongoDB (Mongoose) |
| **Blockchain** | Solidity 0.8.19, ethers.js 6, Ethereum Sepolia |
| **PDF Generation** | PDFKit (BOCW accident claims, wage slips) |
| **Scheduling** | node-cron (fraud detection, safety alerts) |
| **Gateway** | http-proxy-middleware (port 3000 → 3001/3003) |
| **Tunnel** | ngrok |
| **Frontend** | Next.js 16, React 19, TypeScript, framer-motion |

---

## Services & Ports

| Service | Port | Start Command |
|---------|------|--------------|
| Gateway (public entry) | **3000** | `npm run gateway` |
| WhatsApp Server | **3001** | `npm run whatsapp` |
| IVR Server | **3003** | `npm run ivr` |
| Frontend (dev) | **3000** | `cd frontend && npm run dev` |

> Run all backend services at once: `npm run dev` (from root — uses `concurrently`)

---

## Blockchain — SwarajID.sol

Deployed on **Ethereum Sepolia** at `0xaf606abd76f9581c02762ba0cb2851215abd328c`.

```
Contract: SwarajID
Network:  Sepolia Testnet
Language: Solidity ^0.8.19

Key Functions:
  registerWorker(address, segment)           — Create on-chain worker identity
  updateScore(address, newScore)             — Update Swaraj Score (0–1000)
  logJobCompletion(address)                  — Increment jobs completed counter
  anchorWageProof(address, docHash, amount, employerId) — Hash-anchor wage slip
  fileGrievance(address)                     — Increment grievance counter
  issueSkillCert(address, skillName, certHash, issuer)  — Issue skill credential
```

**Gasless for workers.** A backend relayer wallet signs and pays all gas. Workers are identified by a deterministic Ethereum address derived from their phone number — same phone always maps to the same address, no MetaMask needed.

**Public verification:** `GET /verify/:address` — renders a worker's on-chain profile + Swaraj Score as a shareable webpage with QR code.

---

## Swaraj Score

The Swaraj Score (0–1000) is a portable, tamper-proof reputation index stored on-chain.

```
Score = (
  ratings_avg × 0.4  +   // Supervisor ratings (fraud-filtered nightly)
  jobs_completed × 0.3 +  // Verified job completions
  skills × 0.2 +          // Issued skill certificates
  grievance_penalty × 0.1 // Small penalty for unresolved disputes
)
```

- **Fraud filter:** A nightly cron job flags supervisors who give 99–100 to >20 workers within 5 minutes, or workers receiving bulk perfect scores from colluding supervisors. Flagged ratings are excluded from score calculation.
- **Top 5%** workers get priority job matching and higher rate negotiations.

---

## Getting Started

### Prerequisites

- Node.js 18+
- MongoDB instance (local or Atlas)
- Twilio account with a phone number (Voice + WhatsApp Sandbox)
- ngrok
- Groq API key (free at [console.groq.com](https://console.groq.com))
- (Optional) Ethereum Sepolia RPC URL + relayer private key

### 1. Clone & Install

```bash
git clone https://github.com/AfterMath-2026/AfterMath_-whoami_Civic.git
cd AfterMath_-whoami_Civic

# Install all dependencies (root + whatsapp + twillo)
npm run install-all
```

### 2. Configure Environment Variables

Create `.env` in both `whatsapp/` and `twillo/` directories:

```bash
# whatsapp/.env  and  twillo/.env
PORT=3001                                 # 3001 for whatsapp, 3003 for twillo
MONGODB_URI=mongodb://localhost:27017/swarajid
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_PHONE_NUMBER=+1XXXXXXXXXX          # Your Twilio number
GROQ_API_KEY=gsk_xxxxxxxxxxxxxxxxxxxxxxxxxxxx

# Blockchain (optional — disables on-chain features if omitted)
ETH_RPC_URL=https://sepolia.infura.io/v3/YOUR_KEY
RELAYER_PRIVATE_KEY=0xYOUR_PRIVATE_KEY

# Safety Guardian (optional)
OPENWEATHER_API_KEY=your_openweather_key

# Gateway
NGROK_URL=https://xxxx.ngrok.io
```

### 3. Start All Services

```bash
# Terminal 1 — start ngrok
ngrok http 3000

# Terminal 2 — start all backend services
npm run dev

# Auto-update Twilio webhooks with the new ngrok URL
NGROK_URL=https://xxxx.ngrok.io npm run webhooks
```

### 4. Configure Twilio

1. **Voice:** Twilio Console → Phone Numbers → Your Number → "A call comes in" → `https://xxxx.ngrok.io/worker` (POST)
2. **WhatsApp Sandbox:** Twilio Console → Messaging → Try WhatsApp → Sandbox Settings → "When a message comes in" → `https://xxxx.ngrok.io/sms` (POST)

### 5. Frontend (optional)

```bash
cd frontend
npm install
npm run dev   # http://localhost:3000
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `MONGODB_URI` | ✅ | MongoDB connection string |
| `TWILIO_ACCOUNT_SID` | ✅ | Twilio Account SID |
| `TWILIO_AUTH_TOKEN` | ✅ | Twilio Auth Token |
| `TWILIO_PHONE_NUMBER` | ✅ | Twilio phone number |
| `GROQ_API_KEY` | ✅ | Groq API key (Llama 3.3 70B) |
| `ETH_RPC_URL` | ⬜ | Ethereum Sepolia RPC endpoint |
| `RELAYER_PRIVATE_KEY` | ⬜ | Relayer wallet private key (gasless txs) |
| `OPENWEATHER_API_KEY` | ⬜ | OpenWeatherMap (Safety Guardian heat alerts) |
| `NGROK_URL` | ⬜ | ngrok public URL (auto-updated by `npm run webhooks`) |

---

## API Reference

### WhatsApp Server (`:3001`)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/sms` | Twilio WhatsApp/SMS webhook — all 5 agents |
| `POST` | `/worker` | Twilio Voice webhook → redirects to IVR |
| `POST` | `/voice/supervisor` | Supervisor rating IVR |
| `GET/POST` | `/verify/:address` | Public blockchain verification page |
| `GET` | `/qr/:address` | QR code for worker identity |
| `GET/POST` | `/contractor` | Contractor hiring dashboard |
| `POST` | `/internal/event` | Cross-server event bridge (from IVR) |
| `GET` | `/admin/active-calls` | Live call monitoring |
| `GET` | `/health` | Health check (MongoDB + blockchain status) |

### IVR Server (`:3003`)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/voice` | Main Civic IVR (Housing / Ration / BMC / Health / e-Shram) |
| `POST` | `/worker` | Worker IVR (Mazdoor Sahayata — Daily Logs) |
| `POST` | `/sms` | SMS webhook |
| `POST` | `/grievance` | Labour union grievance filing API |
| `GET` | `/admin` | Admin dashboard UI |

### Gateway (`:3000`)

| Path Prefix | Routes To |
|-------------|-----------|
| `/voice/*`, `/worker/*`, `/grievance/*`, `/admin/*` | IVR Server `:3003` |
| `/sms/*`, `/verify/*`, `/qr/*`, `/contractor/*`, `/internal/*` | WhatsApp Server `:3001` |

---

## Frontend

The landing page (`/frontend`) is built with **Next.js 16 + React 19 + TypeScript**.

**Key sections:**
- Hero with live WhatsApp chat mockup
- 5 Agents grid (individual agent cards with voice triggers)
- How It Works — 4-step flow (voice note → Groq AI → agent → on-chain)
- Platform Features — Self-sovereign identity, IVR + WhatsApp, Labour Codes, fraud-proof ratings
- Impact counters — Workers protected, wages secured, safety incidents, grievances filed
- CTA footer

```bash
cd frontend
npm install
npm run dev    # dev server
npm run build  # production build
```

---

## Team

Built at **AfterMath 2026** hackathon by team **whoami**.

---

*Swaraj-ID is open-source. MIT License.*