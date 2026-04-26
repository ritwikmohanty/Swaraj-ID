# Swaraj-ID — Complete Backend & Idea Context for Frontend Development

---

## 1. THE IDEA

**Swaraj-ID** is a voice-first, WhatsApp + IVR AI platform for India's 450 million informal migrant labour workers (construction mazdoors, domestic helpers, street vendors, gig workers). It gives them a **self-sovereign identity** and a living, verifiable **"Swaraj Score"** (0–1000) backed by a Polygon Edge blockchain smart contract.

### The Problem
India's 90% informal workforce has **zero professional trail**. Workers arrive at Mumbai chowks every morning and their entire history — skills, reliability, wages, safety records — resets to zero. They can't prove past performance, can't demand fair wages, can't report violations. This means:
- Stagnant wages (₹400–600/day)
- Wage theft, no contracts
- Life-threatening heat/accidents (~38 fatal daily nationally)
- No pensions, healthcare, or social security
- Zero collective bargaining power

### The Solution
**One WhatsApp number, five specialised AI voice agents:**

| Agent | Name | Covers |
|-------|------|--------|
| **1** | Job Finder | Real-time chowk matching, verified site openings, migration advice |
| **2** | Wage Protector | Daily work logging, wage verification, dispute filing, monthly summaries |
| **3** | Safety Guardian | Heat/PPE alerts, symptom triage, SOS, accident recording, BOCW claims, housing grievances |
| **4** | Rights Advocate | Entitlement/scheme checks, collective RTI/grievance filing, Labour Code lessons |
| **5** | Skill Builder & Score Master | Supervisor ratings → Swaraj Score, skill badges, QR verification, proof sharing |

Workers interact via **voice notes on WhatsApp** or **IVR phone calls** in Hindi/Marathi/Bhojpuri. The AI (Groq Llama 3.3 70B) handles all conversations. Supervisors rate workers via voice, which mints on-chain ratings.

---

## 2. ARCHITECTURE OVERVIEW

```
                        ┌─────────────────────┐
                        │      ngrok          │
                        │   (port 3000)       │
                        └──────────┬──────────┘
                                   │
                        ┌──────────▼──────────┐
                        │   Gateway (3000)    │
                        │   gateway.js        │
                        └──────────┬──────────┘
                                   │
              ┌────────────────────┼────────────────────┐
              │                                         │
    ┌─────────▼─────────┐                    ┌──────────▼──────────┐
    │ WhatsApp Server   │                    │  IVR Server (Legacy)│
    │  (port 3001)      │                    │  (port 3003)        │
    │  whatsapp/server.js│                    │  twillo/server.js   │
    └─────────┬─────────┘                    └─────────────────────┘
              │
    ┌─────────▼──────────────────────────────┐
    │              MongoDB                    │
    │     mongodb://localhost:27017/swaraj_id │
    └─────────┬──────────────────────────────┘
              │
    ┌─────────▼──────────────────────────────┐
    │        Polygon/Sepolia Blockchain       │
    │        SwarajID.sol Smart Contract      │
    └────────────────────────────────────────┘
```

### Gateway Routes (gateway.js → port 3000)
| Path | Proxied To | Purpose |
|------|-----------|---------|
| `/voice/*` | WhatsApp (3001) | Twilio voice webhooks |
| `/worker/*` | WhatsApp (3001) | Worker IVR module |
| `/sms/*` | WhatsApp (3001) | Twilio WhatsApp messaging webhook |
| `/verify/*` | WhatsApp (3001) | Blockchain verification pages |
| `/qr/*` | WhatsApp (3001) | QR code generation |
| `/contractor/*` | WhatsApp (3001) | Contractor dashboard/API |
| `/internal/*` | WhatsApp (3001) | Cross-server event bridge |
| `/admin/*` | WhatsApp (3001) | Admin endpoints |
| `/grievance/*` | IVR (3003) | Labour grievance API |

---

## 3. DATABASE — MongoDB Models

### 3.1 Worker Model (`whatsapp/models/Worker.js`)
```javascript
{
  workerId: "WKR-MUM-20260228-00001",   // Auto-generated
  phone: "+919876543210",
  name: "Ramesh Kumar",
  city: "Mumbai",
  workType: "construction",             // construction, domestic, vendor, transport, factory, gig
  walletAddress: "0x...",               // Deterministic from phone via ethers
  supervisorPhone: "+91...",
  toliName: "Sharma Toli",
  aadhaarLast4: "7890",
  swarajScore: 500,                     // 0-1000, default 500
  ratings: [{
    skillTag: "Masonry",                // Skill name
    skillScore: 85,                     // 0-100
    safetyScore: 90,                    // 0-100
    date: Date,
    supervisorPhone: "+91...",
    toliName: "...",
    flagged: false,                     // Fraud detection flag
    flagReason: null
  }],
  workLog: [{
    date: Date,
    hours: 8,
    rate: 650,
    earned: 650,
    paid: false
  }],
  disputes: [ObjectId],                 // References to Dispute model
  lastJobDate: Date,
  registeredAt: Date
}
// Indexes: { city: 1, lastJobDate: 1, swarajScore: -1 }
```

### 3.2 Dispute Model (`whatsapp/models/Dispute.js`)
```javascript
{
  disputeId: "DSP-20260228-00003",
  workerId: ObjectId,
  unpaidDays: 8,
  totalDue: 5200,
  avgRate: 650,
  status: "open" | "resolved" | "closed",
  complaintDraft: "Wage Dispute Notice...",
  createdAt: Date
}
```

### 3.3 SafetyEvent Model (`whatsapp/models/SafetyEvent.js`)
```javascript
{
  workerId: ObjectId,
  phone: "+91...",
  type: "heat_complaint" | "symptom_report" | "sos" | "accident" |
        "safety_check" | "housing_grievance" | "bocw_claim",
  severity: "mild" | "moderate" | "severe",
  alertLevel: "SAFE" | "YELLOW" | "ORANGE" | "RED",
  data: {},                              // Flexible payload per type
  resolved: false,
  escalated: false,
  createdAt: Date
}
```

### 3.4 Toli Model (`whatsapp/models/Toli.js`)
```javascript
{
  supervisorPhone: "+91...",
  toliName: "Sharma Toli",
  workers: ["+91...", "+91..."],          // Array of worker phone numbers
  siteLocation: "Andheri East"
}
```

### 3.5 Job Model (`whatsapp/models/Job.js`)
```javascript
{
  contractorId: "contractor phone",
  city: "Mumbai",
  skill: "Masonry",
  budget: 800,                           // Per day rate
  workers: [{
    phone: "+91...",
    name: "Ramesh",
    swarajScore: 720,
    status: "pending" | "accepted" | "rejected"
  }],
  jobDate: Date,
  status: "active" | "completed" | "cancelled",
  createdAt: Date
}
```

### 3.6 VerificationCode Model (`whatsapp/models/VerificationCode.js`)
```javascript
{
  code: "A1B2C3D4",                      // 8-char alphanumeric
  workerId: ObjectId,
  expiresAt: Date,                       // TTL indexed
  isValid() { return this.expiresAt > new Date(); }
}
```

### 3.7 Session Model (`whatsapp/models/Session.js`)
```javascript
{
  sessionId: "phone_number",
  type: "message" | "voice",
  step: "IDLE",
  data: {},
  updatedAt: Date                        // TTL: 24 hours
}
```

---

## 4. API ENDPOINTS (Backend Server — port 3001)

### 4.1 Health & Admin
| Method | Path | Response |
|--------|------|----------|
| `GET` | `/health` | `{ status, service, timestamp, activeCalls, mongodb, blockchain: { enabled, contract } }` |
| `GET` | `/admin/active-calls` | `{ success, count, calls[] }` |
| `GET` | `/` | Service info + all endpoint paths |

### 4.2 WhatsApp Messaging Webhook
| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/sms` | Main Twilio WhatsApp webhook — handles ALL incoming messages (text + voice notes) |

The `/sms` webhook is the **primary interface**. It handles:
- Voice note transcription (Groq Whisper)
- 5-agent intent routing
- Supervisor toli registration & rating
- Worker registration (multi-step)
- Daily work logging
- Wage dispute filing
- Monthly summaries
- Entitlement checks
- Swaraj Score lookup
- QR/verification code generation
- Safety guardian flows (heat, SOS, accidents, symptoms, PPE checks, housing)
- Job acceptance + Aadhaar verification
- 8-char contractor verification code lookup

### 4.3 Worker IVR (Voice Calls)
| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/worker` | IVR entry — greeting + 5-option worker sub-menu |
| `POST` | `/worker/menu-select` | DTMF selection |
| `POST` | `/worker/register-name` | Start registration |
| `POST` | `/worker/register-name-capture` | Capture name via speech |
| `POST` | `/worker/register-city-capture` | Capture city |
| `POST` | `/worker/register-work-capture` | Capture work type |
| `POST` | `/worker/log-start` | Start daily log |
| `POST` | `/worker/log-hours-capture` | Capture hours |
| `POST` | `/worker/log-rate-capture` | Capture rate |
| `POST` | `/worker/dispute-start` | Start dispute flow |
| `POST` | `/worker/dispute-days-capture` | Capture unpaid days |
| `POST` | `/worker/summary` | Monthly summary |
| `POST` | `/worker/entitlements` | Scheme eligibility |
| `POST` | `/worker/end` | End call |
| `POST` | `/worker/call-status` | Call status webhook |

### 4.4 Supervisor IVR
| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/voice/supervisor` | Supervisor voice IVR (toli register, rate, verify) |
| `POST` | `/voice/supervisor/select` | Menu selection |
| `POST` | `/voice/supervisor/register-*` | Registration steps |
| `POST` | `/voice/supervisor/rate-*` | Rating steps |

### 4.5 Verification & QR
| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/verify/:address` | **Public HTML page** — Shows worker's blockchain Swaraj Score + profile |
| `GET` | `/qr/:address` | Returns QR code PNG image for the verify URL |

### 4.6 Contractor API
| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/contractor/workers` | Worker leaderboard (fairness-sorted by city, skill) |
| `POST` | `/contractor/demand` | Post job demand → auto-allocates workers + sends WhatsApp notifications |
| `GET` | `/contractor/jobs` | List contractor's jobs |
| `GET` | `/contractor/dashboard` | **HTML dashboard** for contractor |

### 4.7 Internal Events (Cross-Server Bridge)
| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/internal/event` | Receives events from IVR server (skill resources, grievance notifications) |

---

## 5. KEY SERVICES (Business Logic)

### 5.1 workerService.js — Core Worker Operations
- `registerWorker(phone, name, city, workType)` → creates Worker + blockchain wallet
- `findWorkerByPhone(phone)` → lookup
- `findWorkersByToli(toliName, supervisorPhone)` → find toli workers
- `registerToli(supervisorPhone, toliName, workers[], siteLocation)` → bulk register toli
- `applyToliRating(ratingPayload, supervisorPhone)` → applies skill/safety ratings + updates blockchain score
- `logWork(workerId, hours, rate)` → daily log entry
- `createDispute(workerId, unpaidDays)` → wage dispute + complaint draft
- `getMonthlySummary(workerId, month, year)` → aggregated stats
- `checkEntitlements(workerId)` → cross-matches worker profile against all schemes
- `getSwarajProfile(phone)` → full profile with on-chain data
- `lookupByCode(code)` → 8-char verification code lookup

### 5.2 blockchainService.js — On-Chain Operations
- **Deterministic wallet**: Each worker gets a wallet derived from `keccak256(phone)` as private key
- **Contract**: `SwarajID.sol` on Sepolia (address in env `SWARAJID_CONTRACT`)
- `registerOnChain(phone, segment)` → registers worker on-chain
- `logJobOnChain(phone)` → increments job count
- `anchorWageProof(phone, hash, amount, employer)` → anchors wage proof
- `fileGrievanceOnChain(phone)` → records grievance
- `issueSkillCert(phone, skillName, certHash, issuer)` → skill certificate
- `updateScoreOnChain(phone, newScore)` → updates Swaraj Score
- `getOnChainProfile(phone)` → reads `{ isRegistered, swarajScore, jobsCompleted, grievanceCount, segment }`
- **Swaraj Score Formula**:
  ```
  avgSkill = average of all skill scores
  avgSafety = average of all safety scores
  jobBonus = min(jobsCompleted * 5, 50)
  safetyBonus = (avgSafety > 80) ? 30 : (avgSafety > 60) ? 15 : 0
  swarajScore = round(avgSkill * 7 + safetyBonus + jobBonus + 200)
  // Clamped to 0–1000
  ```

### 5.3 safetyGuardianService.js — Agent 3 (1200+ lines)
Full Agent 3 implementation with 15 features:
- **Weather Pipeline**: OpenWeatherMap API → cached in-memory per city
- **Thresholds**: Temperature (38/41/44°C), Humidity (70%), AQI (200), UV (8)
- **Heat Index**: NWS formula calculation
- **Alert Levels**: SAFE / YELLOW / ORANGE / RED
- **Morning Broadcast**: 6:30am IST → WhatsApp to all workers at risky sites
- **Intent Detection**: Keywords for heat, accident, safety check, housing, symptoms, SOS, clinic
- **Heat Complaint Handler**: Acknowledges + advises + logs SafetyEvent
- **Symptom Triage**: Multi-step LLM-powered symptom collection → severity assessment
- **Nearest Clinic Finder**: Haversine distance to pre-loaded Mumbai clinics
- **Emergency SOS**: Parallel notifications to emergency contact + supervisor + worker
- **Accident Recorder**: 5-question multi-turn (what/when/where/injury/witnesses)
- **BOCW Claim PDF**: Auto-generates Form XIV using `pdfkit`
- **PPE Safety Check**: 5-question checklist (helmet/harness/footwear/water/unsafe)
- **Safety Score Update**: Computes safety subscore (0–100)
- **Housing Grievance**: 3-step collection → PG Portal filing simulation
- **Health Broadcasts**: Seasonal tips (monsoon, summer, winter) — Monday mornings
- **Cross-Agent Escalation**: 10+ similar incidents → triggers collective grievance

### 5.4 workerGroqService.js — AI Extraction (LangChain + Groq)
- `extractToliRegistration(text)` → extracts `{ toliName, workers[{name, phone}], siteLocation }` from supervisor voice
- `extractToliRating(text, history?)` → extracts `{ toliName, skillTag, skillScore, safetyScore, clarificationNeeded }` with Zod validation
- `detectWorkerIntent(text)` → classifies into: `register, daily_log, dispute, summary, entitlement, score, help, menu, job, safety_*`
- `detectSupervisorIntent(text)` → `registration | rating | unknown`
- `extractName/City/WorkType/Number(text)` → structured extraction
- `getWorkerAIResponse(text, workerProfile, context)` → general AI chat fallback

### 5.5 fraudDetection.js — Nightly Cron Job
- **Rule A**: Supervisor gives 99-100 to 20+ workers in 5 minutes → flag all
- **Rule B**: Worker gets multiple perfect scores from different supervisors same day → flag
- Flagged ratings get `flagged: true, flagReason: "..."` in the Worker model

### 5.6 conversationState.js — Voice Call State
- In-memory Map backed by MongoDB `Session` collection
- Tracks: language, transcript, module, step, case data, worker profile, flow state

### 5.7 messageState.js — WhatsApp State
- In-memory Map backed by MongoDB `Session` collection
- Tracks: step (`IDLE`, `AWAITING_RATING_CONFIRMATION`, `AWAITING_CORRECTION`, `AWAITING_AADHAAR_JOB`, `AWAITING_AADHAAR_CONTRACTOR`, `menu`, `register_name`, `register_city`, `register_work`, `log_hours`, `log_rate`, `dispute_days`, `safety_*` etc.), data, message history (last 20)
- Persisted to DB, restored on server restart

---

## 6. BLOCKCHAIN — SwarajID.sol Smart Contract

**Network**: Sepolia testnet (configurable)
**Contract Address**: Set via `SWARAJID_CONTRACT` env var

### On-Chain Data Structures
```solidity
struct WorkerProfile {
    bool isRegistered;
    uint256 swarajScore;       // 0 to 1000
    uint256 jobsCompleted;
    uint256 grievanceCount;
    uint256 lastUpdated;
    string segment;            // "construction", "domestic", etc.
}

struct WageProof {
    bytes32 docHash;           // Hash of wage slip / audio log
    uint256 amount;
    uint256 timestamp;
    string employerId;
}

struct SkillCert {
    bytes32 certHash;
    string skillName;          // "Masonry L1"
    uint256 issuedAt;
    string issuer;
}
```

### Contract Functions
| Function | Access | Description |
|----------|--------|-------------|
| `registerWorker(addr, segment)` | Manager | Register worker (starts at score 500) |
| `updateScore(addr, newScore)` | Manager | Update Swaraj Score (0–1000) |
| `logJobCompletion(addr)` | Manager | Increment job count |
| `anchorWageProof(addr, hash, amount, employer)` | Manager | Anchor wage proof hash |
| `fileGrievance(addr)` | Manager | Increment grievance count |
| `issueSkillCert(addr, skill, hash, issuer)` | Manager | Issue skill certificate |
| `getWorkerProfile(addr)` | View | Read full profile |
| `getWageHistory(addr)` | View | Read all wage proofs |
| `getSkillPortfolio(addr)` | View | Read all skill certificates |

### Wallet Derivation
Workers don't have wallets — the server deterministically derives one:
```javascript
const wallet = new ethers.Wallet(ethers.keccak256(ethers.toUtf8Bytes(phone)));
// e.g., phone "+919876543210" → always the same wallet address
```

---

## 7. THE 5 AGENT FLOWS (WhatsApp Message States)

### Menu System
When a worker sends `hi/hello/menu/start`, they see:
```
🏗️ SWARAJ-ID — Mazdoor Sahayata
Aapka apna pehchaan aur suraksha platform

1️⃣ Kaam Dhundo (Job Finder)
2️⃣ Paisa Suraksha (Wage Protector)
3️⃣ Suraksha & Swasthya (Safety Guardian)
4️⃣ Haq & Shikayat (Rights Advocate)
5️⃣ Skill & Score (Skill Builder)

Koi bhi number bhejein ya voice note mein baat karein.
```

### Agent 2 Sub-Menu (Wage Protector)
```
2.1 — Naya Registration
2.2 — Aaj ka kaam record karo
2.3 — Paisa nahi mila (Dispute)
2.4 — Mahine ka hisaab (Summary)
```

### Agent 3 Sub-Menu (Safety Guardian)
```
3.1 — Garmi / Heat Complaint
3.2 — Safety Check (PPE Checklist)
3.3 — Accident Report
3.4 — Housing / Sanitation Grievance
3.5 — Symptom Report
3.6 — Emergency SOS
3.7 — Nearest Clinic
3.8 — Health Tip
```

### Agent 4 Sub-Menu (Rights Advocate)
```
4.1 — Yojana / Scheme Eligibility
4.2 — Grievance / Shikayat File
```

### Agent 5 Sub-Menu (Skill Builder)
```
5.1 — Mera Swaraj Score
5.2 — QR Code / Proof Link
5.3 — Verify Worker
```

---

## 8. SUPERVISOR FLOW

Supervisors interact on the **same WhatsApp number**. The system auto-detects supervisor intent:

### Toli Registration
Supervisor sends a voice note like: *"Aaj mere saath Ramesh 9876543210, Suresh 9876543211, Mohan 9876543212 hai. Site Andheri East."*
→ AI extracts worker names, phones, and site → bulk-registers all workers → assigns to toli.

### Toli Rating
Supervisor sends: *"Ramesh ka masonry 85 hai, safety 90. Suresh ka electrical 70, safety 80."*
→ AI extracts structured ratings → asks for confirmation ("YES bhejein") → applies ratings → updates blockchain Swaraj Score → sends each worker their updated score via WhatsApp.

### Fraud Detection
System runs nightly cron to detect suspicious rating patterns (bulk perfect scores, colluding supervisors).

---

## 9. CONTRACTOR FLOW

### Worker Leaderboard API
`GET /contractor/workers?city=Mumbai&skill=Masonry`
→ Returns workers sorted by **fairness**: workers who haven't worked recently get priority (anti-exploitation).

### Demand Posting
`POST /contractor/demand` with `{ city, skill, budget, count, jobDate, contractorPhone }`
→ System auto-allocates top workers → sends WhatsApp to each: "Kal Masonry ka kaam hai, ₹800/day. YES bhejein accept karne ke liye."
→ Worker replies YES → system asks for 12-digit Aadhaar → verifies → confirms job.

### Verification Code Flow
Worker sends "5.2" → gets 8-char code (e.g., `A1B2C3D4`) valid for 1 hour.
Contractor sends that code → system asks for worker's 12-digit Aadhaar → verifies last 4 match → shows worker's full profile, score, and recommended wage tier.

---

## 10. VERIFICATION PAGE (`/verify/:walletAddress`)

Public HTML page that shows:
- Worker name, city, work type
- **Swaraj Score** (0–1000) with color coding
- Top skill and average skill score
- Jobs completed
- Blockchain verification status
- Last updated timestamp
- Contract address on Etherscan

This is what the frontend's **Worker PWA** should enhance.

---

## 11. ENTITLEMENTS/SCHEMES DATA

The system cross-matches worker profile (age, city, workType, daysWorked) against:

| Scheme | Criteria | Benefit |
|--------|----------|---------|
| e-Shram UAN | Age 16-59, unorganized, income < ₹2L | ₹2L accident insurance |
| PM-JAY (Ayushman) | SECC listed, specific occupations | ₹5L/yr hospitalization |
| MJPJAY | Maharashtra, income < ₹1L | ₹1.5L/yr |
| PM Shram Yogi Mandhan | Age 18-40, income < ₹15K/mo | ₹3,000/mo pension after 60 |
| IGNOAPS | Age 65+, BPL | ₹600/mo |
| BOCW Welfare | Construction, 90+ logged days | Education, medical, housing, pension, maternity |
| PM Suraksha Bima | Age 18-70 | ₹20/yr → ₹2L accident cover |
| PM Jeevan Jyoti | Age 18-55 | ₹436/yr → ₹2L life cover |

---

## 12. CRON JOBS (Scheduled Tasks)

| Schedule | Job | Description |
|----------|-----|-------------|
| 6:00am & 12:00pm IST | Weather Cache Refresh | Fetch OpenWeatherMap data for Mumbai |
| 6:30am IST | Morning Safety Broadcast | WhatsApp alerts to workers at YELLOW+ sites |
| Monday 7:00am IST | Weekly Health Tip | Seasonal health message to all workers |
| Every hour | SOS Follow-Up | Check unresolved SOS events, send follow-up |
| Nightly | Fraud Detection | Flag suspicious rating patterns |

---

## 13. ENVIRONMENT VARIABLES

```env
PORT=3001
MONGODB_URI=mongodb://localhost:27017/swaraj_id
TWILIO_ACCOUNT_SID=...
TWILIO_AUTH_TOKEN=...
TWILIO_PHONE_NUMBER=+91...
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
GROQ_API_KEY=gsk_...
OPENWEATHERMAP_API_KEY=...
ETH_RPC_URL=https://sepolia.infura.io/v3/...
RELAYER_PRIVATE_KEY=0x...
SWARAJID_CONTRACT=0x...
NGROK_URL=https://xxxx.ngrok.io
BASE_URL=https://swaraj.id
BRIDGE_SECRET=...
```

---

## 14. WHAT THE FRONTEND NEEDS TO BUILD

### Frontend 1: Worker PWA (Basic Android, 2G-friendly)
- **Swaraj Score Display**: Large circular progress ring (0–1000), color-coded (red < 400, amber 400–700, green > 700)
- **Skill Badge Wall**: Visual badges for each skill tag (Masonry, Electrical, etc.), gold above 85/100
- **Timeline of Ratings**: Vertical scrollable — date, supervisor, skill, score dots
- **One-Tap Proof Share**: Generates 8-char code → pre-fills WhatsApp share
- **Safety Score Ring**: Separate safety subscore ring
- **Active Alerts Banner**: RED/ORANGE heat alerts at top
- **Language Toggle**: Hindi / Marathi / English

### Frontend 2: Judge/Stakeholder Demo Dashboard
- **Live Mumbai Map**: Mapbox/Leaflet, construction sites as pulsing dots, color = safety alert level
- **Swaraj Score Distribution**: Histogram of all workers' scores
- **Real-Time Activity Feed**: Anonymised live events ("Worker reported heat symptoms", "Toli rated 91/100")
- **Impact Counters**: Workers Protected, Wages Secured, Incidents Recorded, Grievances Filed
- **Safety Score Leaderboard**: Sites ranked by aggregate safety
- **Labour Code Violation Tracker**: Detected vs Resolved line chart
- **Live Bot Simulator**: WhatsApp-style chat UI to demo the bot
- **Collective Grievance Heatmap**: Density overlay on Mumbai map

### API Endpoints the Frontend Should Call
| Endpoint | Method | For |
|----------|--------|-----|
| `/health` | GET | System status |
| `/verify/:address` | GET | Worker profile (currently HTML, could be JSON) |
| `/qr/:address` | GET | QR code PNG |
| `/contractor/workers?city=&skill=` | GET | Worker leaderboard |
| `/contractor/jobs` | GET | Job listings |
| `/contractor/demand` | POST | Post job demand |
| `/admin/active-calls` | GET | Active calls |
| `/sms` | POST | Send message to bot (for simulator) |

**Note**: You'll likely need to add new JSON API endpoints for the frontend dashboards (worker stats aggregation, safety events list, grievance heatmap data, score distribution, etc.). The current backend serves mostly Twilio webhook responses (TwiML XML) and a few HTML pages.

---

## 15. TECH STACK SUMMARY

| Layer | Technology |
|-------|------------|
| **Backend** | Node.js + Express.js |
| **AI** | Groq Llama 3.3 70B (via LangChain + direct API) |
| **Voice** | Twilio Voice (IVR) + Twilio WhatsApp |
| **Transcription** | Groq Whisper (voice notes) |
| **Database** | MongoDB + Mongoose |
| **Blockchain** | Solidity (SwarajID.sol) on Sepolia, ethers.js v6 |
| **PDF Generation** | pdfkit (BOCW claims) |
| **Gateway** | Express + http-proxy-middleware |
| **Cron** | node-cron |
| **Frontend (planned)** | Next.js (in `/frontend/`) |
