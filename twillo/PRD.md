# PRD: Worker Lifecycle IVR — Voice-First Labour Access Layer

> **Version:** 1.0  
> **Date:** 2026-02-28  
> **Stack:** Node.js / Express / Twilio Voice / Groq Llama 3.3 70B  
> **Constraint:** 100% AI-driven responses via Groq — zero static/hardcoded replies for worker flows

---

## 1. Problem Statement

India's 450M+ informal workers (construction mazdoors, domestic helpers, street vendors, gig workers) have **no digital trail** of their work. They can't prove hours worked, can't dispute unpaid wages, and don't know which welfare schemes they qualify for. Most are **phone-only** users — no apps, no forms, no internet.

This PRD extends the existing Civic Voice IVR (Housing/Ration/e-Shram/BMC/Health) with **5 new worker-centric voice flows** that run entirely on Groq AI, turning a simple phone call into a complete labour rights platform.

---

## 2. New IVR Menu Structure

The existing 5-option IVR is extended to **8 options** (or a sub-menu under option 3):

```
Existing:
  1 – Housing (SRA)
  2 – Ration (PDS)
  3 – Worker Services ← EXPANDED (was: e-Shram Registration only)
  4 – Civic Complaint (BMC)
  5 – Health & Pension

New Sub-Menu under Press 3 (Worker Services):
  "Aap Worker Services mein hain."
  1 – Naya registration (Worker Onboarding)
  2 – Aaj ka kaam record karo (Daily Work Log)
  3 – Paisa nahi mila — shikayat (Wage Dispute)
  4 – Mahine ka hisaab (Monthly Summary)
  5 – Yojana eligibility check (Entitlement Check)
  0 – Wapas main menu
```

---

## 3. Feature Specifications

### 3.1 Worker Onboarding (Voice Registration)

**Trigger:** Worker presses 3 → 1, or says "registration / naya card / mera naam darj karo"

**AI-Driven Conversational Flow:**
The Groq AI conducts a multi-turn conversation collecting:

| Field | AI Prompt (Hindi) | Validation |
|-------|-------------------|------------|
| `name` | "Aapka poora naam bataiye" | Min 2 words, no digits |
| `city` | "Aap kis shehar mein kaam karte hain?" | Match against known Maharashtra cities/districts |
| `work_type` | "Aap kis tarah ka kaam karte hain? Jaise construction, driving, ghar ka kaam, vendor..." | Map to `occupation_categories` from `eshram_worker.json` |
| `age` | "Aapki umar kitni hai?" | 16–80 numeric |
| `mobile` | Extracted from Twilio `req.body.From` | Auto-captured, not asked |
| `aadhaar_last4` | "Apne Aadhaar card ke aakhri 4 digit bataiye" | Exactly 4 digits |

**System Actions (post-collection):**
1. Generate `Worker ID` → format: `WKR-CITYCODE-YYYYMMDD-XXXXX`
2. Store worker profile in `workerProfiles` Map (upgrade to DB later)
3. Confirm via TTS: *"Aapka Worker ID hai WKR-MUM-20260228-00001. Yeh SMS bhi aa jayega."*
4. Send SMS with Worker ID + registration summary

**Edge Cases:**
- Worker already registered (same phone number) → "Aapka pehle se registration hai, Worker ID: WKR-..."
- Name contains digits → AI re-asks: "Kripya sirf apna naam bataiye, number nahi"
- Unrecognized occupation → AI offers categories: "Kya aap construction, domestic, vendor, ya transport mein kaam karte hain?"
- Age out of range (< 16 or > 80) → "Registration ke liye umar 16 se 80 saal ke beech honi chahiye"
- Caller hangs up mid-flow → Save partial profile, resume on next call from same number

**Worker Profile Schema (MongoDB `Worker` Model):**
```json
{
  "_id": "60d5ecb8b3b3a3...",
  "workerId": "WKR-MUM-20260228-00001",
  "name": "Ramesh Kumar",
  "phone": "+919876543210",
  "city": "Mumbai",
  "district": "Mumbai Suburban",
  "workType": "construction",
  "workTypeLabel": "Building and Construction Worker",
  "age": 35,
  "aadhaarLast4": "7890",
  "registeredAt": "2026-02-28T14:30:00.000Z",
  "status": "active",
  "totalDaysWorked": 0,
  "totalEarnings": 0,
  "pendingDues": 0,
  "ledger": [],
  "disputes": [],
  "entitlements": []
}
```

---

### 3.2 Daily Work Logging (Core Feature)

**Trigger:** Worker presses 3 → 2, or says "kaam record karo / aaj ka hisaab"

**Pre-condition:** Worker must be registered (phone number lookup)

**AI-Driven Conversational Flow:**

| Field | AI Prompt (Hindi) | Validation |
|-------|-------------------|------------|
| `hours` | "Aaj kitne ghante kaam kiya?" | 1–24 numeric, extract from speech ("aath ghante" → 8) |
| `daily_rate` | "Din ka rate kya tha?" | ₹100–₹5000, extract from speech ("chhe sau" → 600) |
| `work_description` | "Kya kaam kiya aaj?" | Free text, optional but AI asks once |
| `employer_name` | "Thekedaar ya malik ka naam?" | Free text, optional |
| `site_location` | "Kaam ki jagah kahan thi?" | Free text, optional |

**System Actions:**
1. Calculate earnings: `hours × (daily_rate / 8)` or use flat `daily_rate` if < 8 hours
2. Append to `worker.ledger[]`
3. Update `worker.totalDaysWorked` and `worker.totalEarnings`
4. Confirm via TTS: *"Aaj ka ₹650, 8 ghante ka kaam record ho gaya. Aapka total is mahine: ₹15,600."*

**Ledger Entry Schema:**
```json
{
  "date": "2026-02-28",
  "hours": 8,
  "dailyRate": 650,
  "earnings": 650,
  "workDescription": "Plaster ka kaam",
  "employerName": "Sharma Contractor",
  "siteLocation": "Andheri construction site",
  "loggedAt": "2026-02-28T18:30:00.000Z",
  "loggedVia": "voice_call",
  "callSid": "CA_abc123"
}
```

**Edge Cases:**
- Worker not registered → "Pehle registration karein. Kya main abhi registration kara doon?"
- Duplicate entry for same date → "Aaj ka kaam pehle se record hai: ₹650, 8 ghante. Kya aap update karna chahte hain?"
- Unrealistic hours (>16) → "Kya aap sach mein 18 ghante kaam kiye? Kripya confirm karein."
- Zero or negative rate → "Rate zero se zyada hona chahiye."
- Speech-to-number failures ("chhe sau pachaas" → 650) → AI retries: "Kya aapka rate ₹650 hai?"
- Weekend/holiday logging → Allow, but AI notes: "Aaj Sunday hai, phir bhi record ho gaya."

---

### 3.3 Wage Dispute Mode

**Trigger:** Worker says "paisa nahi mila / payment nahi hua / hisaab baaki hai" or presses 3 → 3

**Pre-condition:** Worker must be registered

**AI-Driven Conversational Flow:**

| Field | AI Prompt (Hindi) | Validation |
|-------|-------------------|------------|
| `unpaid_days` | "Kitne din ka paisa nahi mila?" | 1–365 numeric |
| `employer_name` | "Thekedaar ya malik ka naam bataiye" | Free text, required |
| `employer_phone` | "Unka phone number hai aapke paas?" | 10-digit or skip |
| `site_location` | "Kaam ki jagah kahan thi?" | Free text |
| `total_due` | Auto-calculated OR "Kitna paisa baaki hai?" | From ledger or spoken amount |
| `last_payment_date` | "Aakhri baar kab paisa mila?" | Date or relative ("do hafte pehle") |

**System Actions:**
1. Cross-reference `worker.ledger[]` to auto-calculate dues if logged
2. If no ledger data, use spoken amount
3. Generate structured complaint draft
4. Update `worker.pendingDues`
5. Create dispute case: `DSP-YYYYMMDD-XXXXX`
6. Send complaint summary via SMS/WhatsApp
7. TTS: *"Aapka complaint message bhej diya gaya hai. Dispute ID: DSP-20260228-00003. Total baaki: ₹5,200."*

**Dispute Schema:**
```json
{
  "disputeId": "DSP-20260228-00003",
  "workerId": "WKR-MUM-20260228-00001",
  "status": "open",
  "employerName": "Sharma Contractor",
  "employerPhone": "+919999999999",
  "siteLocation": "Andheri East",
  "unpaidDays": 8,
  "totalDue": 5200,
  "lastPaymentDate": "2026-02-14",
  "calculationMethod": "ledger_based",
  "ledgerEntries": ["2026-02-15", "2026-02-16", "..."],
  "complaintDraft": "...",
  "createdAt": "2026-02-28T19:00:00.000Z",
  "resolvedAt": null,
  "callSid": "CA_xyz789"
}
```

**Complaint SMS Template:**
```
Wage Dispute Notice
Worker: Ramesh Kumar (WKR-MUM-20260228-00001)
Employer: Sharma Contractor
Unpaid Days: 8
Total Due: ₹5,200
Site: Andheri East
Date Filed: 28-Feb-2026
Dispute ID: DSP-20260228-00003
Helpline: 14434 / 1800-11-4434
```

**Edge Cases:**
- No ledger entries exist → Use spoken amount, mark `calculationMethod: "self_reported"`
- Partial payments → AI asks: "Kuch paisa mila tha? Kitna mila?"
- Employer name unknown → "Theek hai, bina naam ke bhi complaint file ho jayegi. Agar baad mein naam pata chale toh batayein."
- Multiple employers owed → AI loops: "Kisi aur ka bhi paisa baaki hai?"
- Dispute already open for same employer → "Aapka pehle se ek dispute khula hai. Kya isme add karna hai?"

---

### 3.4 Monthly Work Summary

**Trigger:** Worker says "mahine ka hisaab / monthly summary" or presses 3 → 4

**Pre-condition:** Worker must be registered

**AI-Driven Response (single AI call, no multi-turn needed):**

The Groq AI receives the complete `worker.ledger[]` for the current month and generates a spoken summary:

```
"Ramesh ji, February 2026 ka aapka hisaab:
Kaam ke din: 22
Total kamai: ₹14,300
Baaki paisa: ₹5,200
Sabse zyada ek din mein: ₹800
Average daily: ₹650
WhatsApp par aapko report aur receipt bhej diya gaya hai."
```

**Summary Schema:**
```json
{
  "workerId": "WKR-MUM-20260228-00001",
  "month": "February",
  "year": 2026,
  "totalDaysWorked": 22,
  "totalEarnings": 14300,
  "pendingDues": 5200,
  "netReceived": 9100,
  "highestDailyEarning": 800,
  "lowestDailyEarning": 500,
  "averageDailyEarning": 650,
  "employers": ["Sharma Contractor", "Gupta Builder"],
  "sites": ["Andheri East", "Bandra West"],
  "generatedAt": "2026-02-28T19:30:00.000Z"
}
```

**Edge Cases:**
- No ledger entries for current month → "Is mahine ka koi kaam record nahi hai. Kya aap rozana kaam record karna shuru karenge?"
- Only 1–2 days logged → Still generate summary, but AI adds: "Sirf 2 din ka record hai, rozana log karne se zyada fayda hoga."
- Mid-month query → Show data up to today's date
- Previous month query → AI asks: "Kya aap pichle mahine ka hisaab chahte hain?" → Show January data
- Worker has disputes → Include pending dues in summary automatically

---

### 3.5 Entitlement Check (Welfare Scheme Eligibility)

**Trigger:** Worker says "mujhe kya milega / yojana / scheme / benefits" or presses 3 → 5

**Pre-condition:** Worker must be registered (uses profile data for auto-matching)

**AI-Driven Eligibility Engine:**

Groq receives the worker's profile + ALL scheme data from all JSON files and performs cross-matching:

#### Complete Entitlement Matrix

| Scheme | Auto-Check Fields | Eligibility Criteria | Benefit |
|--------|-------------------|---------------------|---------|
| **e-Shram UAN** | `age`, `workType` | 16–59, unorganized sector, income < ₹2L | ₹2L accident insurance, ₹1L partial disability |
| **PM-JAY (Ayushman)** | `workType`, `city` | SECC 2011 listed, specific occupations | ₹5L/yr hospitalization |
| **MJPJAY** | `city` (Maharashtra only) | Yellow/Orange ration card, income < ₹1L | ₹1.5L/yr (₹2.5L kidney) |
| **PM Shram Yogi Mandhan** | `age` | 18–40, unorganized, income < ₹15K/mo | ₹3,000/mo pension after 60 |
| **IGNOAPS (Old Age)** | `age` | 65+, BPL | ₹600/mo |
| **Sanjay Gandhi Niradhar** | `age`, gender (if collected) | Widow/destitute/disabled/orphan <25, income < ₹21K | ₹1,000–1,500/mo |
| **BOCW Welfare** | `workType` = construction | 90+ days construction work in past year | Education, medical, housing, pension, maternity |
| **PM-SYM (Pension)** | `age` | 18–40 | ₹55–200/mo contribution → ₹3,000/mo at 60 |
| **PM Suraksha Bima** | `age` | 18–70 | ₹20/yr → ₹2L accident cover |
| **PM Jeevan Jyoti Bima** | `age` | 18–55 | ₹436/yr → ₹2L life cover |

#### Child & Family Benefits (Edge Cases)

| Scheme | Condition | Benefit |
|--------|-----------|---------|
| **Scholarship (Labour child)** | Worker's child, class 1–12 | ₹2,000–25,000/yr |
| **Maternity Benefit** | Female worker, registered BOCW | ₹15,000–30,000 |
| **Housing Assistance** | Registered BOCW, no house | ₹1–2L grant |
| **Tool Kit Allowance** | Specific trades | ₹2,000–5,000 one-time |
| **Funeral Assistance** | Death of registered worker | ₹10,000–2,00,000 |
| **Disability Pension** | 40%+ disability | ₹1,000–3,000/mo |

#### BOCW (Building & Other Construction Workers) — Deep Dive

Applicable when `workType === 'construction'` and worker has **90+ logged days**:

```json
{
  "scheme": "BOCW Maharashtra",
  "board": "Maharashtra Building & Other Construction Workers Welfare Board",
  "registration_fee": "₹25 + ₹1 contribution",
  "renewal": "Every 3 years",
  "eligibility": {
    "age": "18-60",
    "work_days": "90+ days in construction in past 12 months",
    "proof": "Employer certificate OR 90-day self-declaration OR work log from this system"
  },
  "benefits": {
    "education": {
      "class_1_to_7": "₹2,000/year/child",
      "class_8_to_10": "₹5,000/year/child",
      "class_11_to_12": "₹8,000/year/child",
      "graduation": "₹15,000/year/child",
      "professional": "₹25,000/year/child",
      "max_children": 2
    },
    "maternity": {
      "female_worker": "₹15,000 for first 2 deliveries",
      "male_worker_wife": "₹10,000 for first 2 deliveries"
    },
    "medical": {
      "hospitalization": "₹1,00,000 max per year",
      "glasses": "₹2,000 once in 3 years",
      "dentures": "₹3,000 once"
    },
    "housing": {
      "new_house": "₹2,00,000 one-time grant",
      "repair": "₹50,000 one-time grant"
    },
    "pension": {
      "monthly": "₹3,000 after age 60",
      "contribution_period": "5+ years"
    },
    "death_benefit": {
      "natural": "₹2,00,000",
      "accident": "₹5,00,000"
    },
    "funeral": "₹10,000",
    "disability": {
      "permanent_full": "₹2,00,000",
      "permanent_partial": "₹1,00,000",
      "temporary": "50% of daily wage during treatment"
    },
    "marriage_assistance": "₹30,000 for 2 children",
    "tool_kit": "₹5,000 one-time"
  },
  "helpline": "1800-233-3355",
  "portal": "https://mahabocw.in",
  "registration_at": "District Labour Office or online via mahabocw.in"
}
```

**AI Response Example:**
```
"Ramesh ji, aapki umar 35 saal hai aur aap construction worker hain.
Aap in yojanaon ke liye eligible ho sakte hain:
Pehla, e-Shram se 2 lakh ka accident insurance.
Doosra, PM Shram Yogi Mandhan se 3 hajar mahina pension 60 saal baad.
Teesra, Construction Worker Board se bacchon ki padhai ke liye 8 hajar rupaye saal.
Kya aap kisi yojana ke baare mein detail jaanna chahte hain?"
```

**Edge Cases:**
- Worker age 62 → Skip PM-SYM (age limit 40), show IGNOAPS if BPL
- Worker age 16 → Only e-Shram, skip pension schemes
- Female construction worker → Include maternity benefit
- Worker with 85 logged days → "Aapko BOCW ke liye 90 din ka proof chahiye. Abhi 85 din logged hain. 5 din aur log karein."
- Worker already has e-Shram → "Aapka e-Shram pehle se hai. Ab BOCW registration karein."
- Worker asks about child scholarship but has no children data → "Aapke kitne bachche hain aur unki class kya hai?"

---

## 4. Technical Architecture

### 4.1 New Files

| File | Purpose |
|------|---------|
| `data/worker_schemes.json` | [NEW] BOCW + child benefits + entitlement matrix |
| `services/workerService.js` | [NEW] Worker CRUD, ledger, disputes, summary calc |
| `services/workerGroqService.js` | [NEW] Worker-specific Groq prompts + multi-turn state machine |
| `routes/worker.js` | [NEW] Sub-IVR routes for all 5 worker flows |

### 4.2 Modified Files

| File | Change |
|------|--------|
| `routes/voice.js` | Add digit `3` sub-menu routing to `/worker/*` |
| `services/conversationState.js` | Add `workerProfile`, `workerFlow`, `workerStep` fields to call state |
| `services/caseGenerator.js` | Add `WKR` and `DSP` prefixes for Worker IDs and Dispute IDs |
| `services/intentRecognition.js` | Add worker-specific keyword patterns for all 5 flows |
| `services/groqService.js` | Add worker module data block + intent instructions |
| `server.js` | Mount `/worker` router |

### 4.3 Conversation State Extensions

```javascript
// New fields added to defaultState in conversationState.js
{
  // ... existing fields ...
  workerProfile: null,          // Resolved worker profile (if registered)
  workerFlow: null,             // 'onboarding' | 'daily_log' | 'dispute' | 'summary' | 'entitlement'
  workerStep: 0,                // Current step in multi-turn flow
  workerCollected: {},          // Data collected during current flow
  workerSubMenu: false          // Flag: currently in worker sub-menu
}
```

### 4.4 Groq AI Integration (Zero Static)

Every worker flow response is generated by Groq. The system prompt changes per-flow:

```
Flow: onboarding  → System prompt includes registration fields + validation rules
Flow: daily_log   → System prompt includes worker profile + today's date + rate validation
Flow: dispute     → System prompt includes ledger data + complaint template
Flow: summary     → System prompt includes full month ledger + calculation instructions
Flow: entitlement → System prompt includes ALL scheme JSONs + worker profile for cross-match
```

**Key Groq Rules for Worker Flows:**
- Extract structured data from speech (numbers, names, dates)
- Return JSON-parseable fields alongside spoken response
- Response format: `{ "spoken": "...", "extracted": { "field": "value" } }`
- This dual-output lets TTS play `spoken` while the server processes `extracted`

### 4.5 Data Flow Diagram

```
Worker Phone Call
    ↓
Twilio (STT) → POST /voice → Press 3 → Worker Sub-Menu
    ↓
POST /worker/select → Pick flow (1–5)
    ↓
POST /worker/process → Multi-turn Groq AI
    ↓                    ↓
    ↓                MongoDB (Mongoose)
    ↓              Worker Profiles & Ledger
    ↓              Dispute Collections
    ↓                    ↓
TwiML Response ← Groq AI Response (spoken + extracted)
    ↓
Twilio (TTS) → Worker hears response
    ↓
WhatsApp PDF / SMS → Summary Reports & Confirmations
```

---

## 5. IVR Flow Diagrams

### 5.1 Onboarding Flow
```
[Call /worker/select with Digits=1]
    ↓
[Check phone in workerProfiles]
    ├─ Found → "Aapka pehle se registration hai" → Show Worker ID
    └─ Not Found → Start onboarding
        ↓
    [Step 1: Ask Name] → Groq extracts name
        ↓
    [Step 2: Ask City] → Groq extracts city
        ↓
    [Step 3: Ask Work Type] → Groq maps to occupation
        ↓
    [Step 4: Ask Age] → Groq extracts number
        ↓
    [Step 5: Ask Aadhaar last 4] → Groq extracts digits
        ↓
    [Generate Worker ID] → Store profile → SMS → Confirm
```

### 5.2 Daily Log Flow
```
[Call /worker/select with Digits=2]
    ↓
[Lookup worker by phone]
    ├─ Not found → "Pehle registration karein" → Redirect to onboarding
    └─ Found → Check today's entry
        ├─ Exists → "Aaj ka record pehle se hai. Update karna hai?"
        └─ New → Start logging
            ↓
        [Step 1: Ask Hours] → Groq extracts number
            ↓
        [Step 2: Ask Rate] → Groq extracts amount
            ↓
        [Step 3: Ask Work Description] → Free text (optional)
            ↓
        [Calculate + Store] → Confirm total
```

---

## 6. API Endpoints (New)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/worker/select` | Worker sub-menu selection (DTMF/speech) |
| `POST` | `/worker/process` | Multi-turn AI processing for all flows |
| `POST` | `/worker/process-step` | Individual step processing in onboarding/dispute |
| `GET` | `/admin/workers` | List all registered workers |
| `GET` | `/admin/workers/:id` | Single worker profile + ledger |
| `GET` | `/admin/disputes` | List all open disputes |

---

## 7. Verification Plan

### 7.1 Automated Tests

**Run existing tests first (must not break):**
```bash
cd twillo
npm test
```

**New test file: `tests/worker.test.js`**
Coverage:
- `workerService.js` — register, lookup, duplicate check, ledger CRUD, dispute CRUD, summary calc
- `routes/worker.js` — HTTP POST simulation for all 5 flows (supertest)
- `workerGroqService.js` — prompt construction, extracted field parsing
- Updated `conversationState.js` — new worker fields
- Updated `caseGenerator.js` — WKR/DSP prefixes

Run:
```bash
cd twillo
npx jest tests/worker.test.js --verbose --forceExit
```

### 7.2 Simulation Scripts

**Full flow simulation (like existing `simulate_call.js`):**
```bash
node simulate_worker_onboarding.js   # Tests registration flow
node simulate_worker_daily_log.js     # Tests work logging
node simulate_worker_dispute.js       # Tests wage dispute
node simulate_worker_summary.js       # Tests monthly summary
node simulate_worker_entitlement.js   # Tests eligibility check
```

Each script hits the local server (`localhost:3001`) with Twilio-format POST requests, stepping through the multi-turn flows with realistic Hindi speech inputs.

### 7.3 Manual Verification

1. Start server: `npm start`
2. Run each simulation script and verify:
   - TwiML XML responses contain AI-generated Hindi text (not hardcoded)
   - Worker ID is generated in correct format
   - Ledger entries persist across calls from same phone number
   - Dispute calculations match ledger data
   - Entitlement check mentions relevant schemes based on worker profile
3. Call your Twilio number → Press 3 → Test each sub-option with real voice

---

## 8. Success Metrics

| Metric | Target |
|--------|--------|
| Registration completion rate | > 80% of callers who start onboarding |
| Daily log time | < 90 seconds per call |
| Dispute resolution acknowledgment | < 3 minutes per call |
| AI response latency | < 2 seconds (Groq Llama 3.3 70B) |
| Entitlement accuracy | 100% match against scheme criteria |
| Zero static responses | All worker flow responses generated by Groq |

---

## 9. Future Scope (Out of PRD v1)

- [x] Database persistence (MongoDB/PostgreSQL replacing in-memory Maps) — **Completed**
- [x] WhatsApp integration for summary PDFs — **Completed**
- [ ] Employer notification system
- [ ] Integration with BOCW online portal (mahabocw.in)
- [ ] Multi-language (Marathi, Gujarati)
- [ ] Geo-fencing for site verification
- [ ] Photo proof upload via WhatsApp
