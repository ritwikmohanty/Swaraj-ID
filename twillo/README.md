# Civic Voice Assistant — Voice-Based Civic Operating System

A unified voice-first Civic Access Layer for Maharashtra's informal citizens. One toll-free number gives access to **Housing (SRA), Ration (PDS), Worker Registration (e-Shram), Civic Complaints (BMC), and Healthcare/Pension** — all via a regular phone call.

> "Instead of solving 5 problems, we solve **access to the state itself**."

## Features

- **5-Module IVR**: Press 1-5 or speak to select Housing, Ration, Worker Registration, Civic Complaint, or Health/Pension
- **AI (optional)**: Groq Llama 3.3 70B Versatile for natural civic responses (free tier at [console.groq.com](https://console.groq.com))
- **Keyword Fallback**: No API key? Pure keyword matching + hardcoded scheme data
- **Hindi-first**: Hindi (primary) + English support
- **Case Tracking**: Auto-generates case IDs, structured complaints, SMS summaries
- **Modular Architecture**: Same engine, 5 scheme plug-ins with different outputs
- **Empathetic UX**: Designed for low-literacy, phone-only users

## Architecture

```
Citizen's Phone (Voice Call)
    ↓
Twilio Voice Gateway (STT/TTS)
    ↓
Express.js Backend (IVR + Module Router)
    ├── Groq AI (Llama 3.3 70B) — module-aware prompts
    └── Keyword Matching + Scheme Data (fallback)
    ↓
5 Civic Modules:
    ┌─────────────┬──────────────────────────────────┐
    │ Module      │ Output                           │
    ├─────────────┼──────────────────────────────────┤
    │ SRA         │ Eligibility + legal notice draft  │
    │ PDS         │ Complaint auto-filed to FPS       │
    │ e-Shram     │ Assisted registration workflow    │
    │ BMC         │ Geo-tagged grievance + escalation │
    │ Health      │ Eligibility check + compliance    │
    └─────────────┴──────────────────────────────────┘
    ↓
Case Generator → SMS Summary → Database (future)
```

## IVR Flow

```
User calls → IVR says:
"Aap kis madad ke liye phone kar rahe hain?"
  1 – Housing (SRA)
  2 – Ration (PDS)
  3 – Worker Registration (e-Shram)
  4 – Civic Complaint (BMC)
  5 – Pension / Health
  0 – Back to main menu (during conversation)
```

## Prerequisites

- Node.js 14+ and npm
- Twilio account with a phone number
- ngrok (for local development)
- (Optional) Groq API key from [console.groq.com](https://console.groq.com)

## Setup

### 1. Install Dependencies

```bash
cd twillo
npm install
```

### 2. Configure Environment Variables

Create `.env`:
```
PORT=3001
TWILIO_ACCOUNT_SID=your_account_sid_here
TWILIO_AUTH_TOKEN=your_auth_token_here
TWILIO_PHONE_NUMBER=+91XXXXXXXXXX
GROQ_API_KEY=your_groq_api_key_here   # optional; get free at https://console.groq.com
NGROK_URL=https://your-ngrok-url.ngrok.io
```

### 3. Get Twilio Credentials

1. Sign up at https://www.twilio.com/try-twilio
2. Get Account SID and Auth Token from Twilio Console
3. Buy a phone number (India +91) with Voice capability

### 4. Start the Server

```bash
npm start        # production
npm run dev      # development with auto-reload
```

Server starts on `http://localhost:3001`

### 5. Expose via ngrok

```bash
ngrok http 3001
```

### 6. Configure Twilio Webhook

1. Twilio Console → Phone Numbers → Your Number
2. "A CALL COMES IN" → Webhook URL: `https://your-ngrok-url.ngrok.io/voice` (POST)
3. Save

## Testing

### Make a Test Call

1. Call your Twilio number
2. IVR greets: "Namaste! Nagrik Suvidha Helpline mein aapka swagat hai"
3. Press 1-5 or speak your choice
4. Try these:
   - **Press 1** → "Kya main SRA ke liye eligible hoon?"
   - **Press 2** → "Mera ration kam mil raha hai"
   - **Press 3** → "Mujhe e-Shram card banana hai"
   - **Press 4** → "Mere area mein sadak mein gaddha hai, Dharavi"
   - **Press 5** → "Ayushman Bharat ke baare mein bataiye"
   - **Press 0** → Go back to main menu

### Monitor

- Health: `http://localhost:3001/health`
- Active calls: `http://localhost:3001/admin/active-calls`

## Groq AI (Optional)

1. Get free API key at [console.groq.com](https://console.groq.com)
2. Add `GROQ_API_KEY=gsk_...` to `.env`
3. Restart — AI generates natural responses using scheme data as context
4. Falls back to keyword matching if key not set or API fails

The AI receives **only the relevant module's data** in its prompt (not all 5), keeping responses focused and fast.

## Project Structure

```
twillo/
├── server.js                  # Express server + monitoring endpoints
├── routes/
│   └── voice.js              # IVR menu, module routing, speech processing
├── services/
│   ├── intentRecognition.js  # Civic keyword matching (30+ intents)
│   ├── responseGenerator.js  # Module-specific response templates
│   ├── groqService.js        # Groq Llama 3.3 70B (module-aware prompts)
│   ├── conversationState.js  # Call state + module + case tracking
│   └── caseGenerator.js      # Case ID generation + SMS formatting
├── data/
│   ├── sra_housing.json      # SRA eligibility, issues, legal templates
│   ├── pds_ration.json       # PDS entitlements, complaints, FPS info
│   ├── eshram_worker.json    # e-Shram registration, benefits, occupations
│   ├── bmc_grievance.json    # BMC complaint categories, wards, SLAs
│   └── health_pension.json   # PMJAY, MJPJAY, pensions, compliance
├── utils/
│   ├── logger.js             # Call event logging
│   └── twimlHelpers.js       # TwiML sanitization for TTS
├── package.json
├── .gitignore
└── README.md
```

## Modules & Intents

| Module | Intents | Output |
|--------|---------|--------|
| **SRA** | eligibility, builder_delay, documents, transit, flat_quality, legal | Eligibility summary, legal notice draft |
| **PDS** | entitlement, short_quantity, quality, shop_closed, card_issue, complaint | Complaint auto-filed, helpline info |
| **e-Shram** | register, eligibility, benefits, documents, occupation | Step-by-step registration workflow |
| **BMC** | pothole, garbage, water, drainage, streetlight, encroachment, building_danger, mosquito | Geo-tagged grievance + SLA + escalation |
| **Health** | ayushman, mjpjay, pension, widow, shram_yogi, denied | Eligibility check, compliance notice |

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/voice` | IVR entry — greeting + 5-option menu |
| `POST` | `/voice/module-select` | DTMF/speech module selection |
| `POST` | `/voice/process-speech` | Module-aware speech processing |
| `POST` | `/voice/handle-followup` | SMS/case/transfer follow-up |
| `POST` | `/voice/call-status` | Twilio call status webhook |
| `GET` | `/health` | Health check |
| `GET` | `/admin/active-calls` | Active call monitor |

## Why This Architecture is Powerful

All 5 problem statements share the same root barriers:
- **Digital divide** — solved by voice-first phone access
- **Language barrier** — solved by Hindi-first + English
- **Documentation complexity** — solved by AI-guided workflows
- **No grievance tracking** — solved by auto-generated case IDs
- **No accountability** — solved by SLA tracking + escalation paths

> "We built a unified Civic Access Layer that works across housing, food security, labour rights, healthcare, and municipal governance."

## Future Enhancements

- [ ] SMS sending via Twilio (case summaries)
- [ ] Call transfer to department helplines
- [ ] Marathi language support
- [ ] Database for case persistence
- [ ] Admin dashboard with analytics
- [ ] WhatsApp integration

## License

ISC
