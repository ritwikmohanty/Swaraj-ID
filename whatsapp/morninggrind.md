# Product Requirements Document (PRD): Swaraj-ID Voice AI Platform
**File:** morninggrind.md
**Platform:** WhatsApp & Twilio IVR 
**Stack:** Node.js, Express, Groq (Llama 3), Twilio, MongoDB, Blockchain Identity

---

## 1. Executive Summary
Swaraj-ID is a voice-first Civic Operating System designed for India's informal and daily-wage workforce (construction workers, domestic help, plumbers, etc.). It bypasses digital literacy barriers by using strictly Voice Notes (WhatsApp) and IVR (Direct Calls) in regional languages (Hindi-first).

The architecture is driven by a network of **5 Specialized Voice Agents**, orchestrated by an Intent Router. This PRD outlines the behavioral, technical, and product specifications for these five agents to solve the core paradoxes of the informal sector.

---

## 2. System Architecture & Orchestration
**Entry Points:**
1. Twilio Voice API (`/voice`, `/worker`, `/supervisorVoice.js`)
2. Twilio WhatsApp API (`/sms`, `/message.js`)

**The Brain (Intent Router):**
A master Groq-powered classifier (`detectWorkerIntent`, `detectSupervisorIntent`) that listens to the raw voice transcript and routes the state machine to one of the 5 specialized Agents below.

---

## 3. The 5 Voice Agents

### Agent 1: Job Finder (Employment & Migration Matcher)
**Target Problem:** Job insecurity, precarious employment, chowk (labor square) exploitation, and blind migration.
- **Voice Triggers:** *"Aaj kaam chahiye"*, *"Job batao"*, *"Kahan jaaun"*
- **Core Capabilities:**
  - **Real-time Chowk Matching:** Matches workers to active verified sites based on their collective Swaraj Score and proximity.
  - **Verified Wage Transparency:** Reads out guaranteed wage ranges based on what previous workers at that site reported on-chain.
  - **Predictive Migration Advice:** Uses anonymized data to advise workers on which cities/sectors currently have labor shortages.
  - **Anti-Bias Engine:** Ensures age and background-aware matching; protects against arbitrary deactivation from contractors.

### Agent 2: Wage Protector (Economic Exploitation Shield)
**Target Problem:** Low wages, delayed payments, middlemen cuts, and economic exploitation.
- **Voice Triggers:** *"Aaj kitna mila"*, *"Paisa nahi mila"*, *"Overtime batao"*
- **Core Capabilities:**
  - **End-of-day Wage Verification:** Cross-checks reported wages against New Labour Code minimums.
  - **Digital Payslips:** Generates SMS/WhatsApp structured payslips for cash transactions.
  - **Auto-Reminders & Escalation:** Sends automated WhatsApp nudges to contractors for delayed payments. Consolidates collective reports of wage theft to flag abusive contractors.
  - **Negotiation Leverage:** Generates a verifiable voice-proof of past earning history to help workers negotiate fair rates in surplus-labor markets.

### Agent 3: Safety & Health Guardian (Worksite & Living Protector)
**Target Problem:** Hazardous working conditions, safety risks, poor health, and inadequate living conditions (shanties).
- **Voice Triggers:** *"Garmi lag rahi hai"*, *"Safety check"*, *"Accident hua"*, *"Ghar ki shikayat"*
- **Core Capabilities:**
  - **Proactive Alerts:** Broadcasts daily voice warnings for heat waves, humidity, pollution limits, and required PPE.
  - **Incident & Symptom Logging:** Records worksite accidents and auto-maps to the nearest free public clinic.
  - **BOCW Claims:** Auto-triggers the drafting of BOCW (Construction Worker Board) compensation claim notices for injuries.
  - **Safety Scoring:** Modifies the site/contractor Swaraj Score based on grievance frequency regarding sanitation and safety.

### Agent 4: Rights & Grievance Advocate (Social Security & Collective Bargaining)
**Target Problem:** Lack of social security, discrimination, contractor exploitation, and weak unionization.
- **Voice Triggers:** *"Labour Code batao"*, *"Grievance file karo"*, *"Bima / scheme chahiye"*
- **Core Capabilities:**
  - **Micro-Lessons:** Delivers 60-second accessible voice lessons on New Labour Codes (layoffs, contracts, strikes).
  - **Voice Contracts:** Facilitates verbal, digital contract creation between worker and contractor.
  - **Auto-Scheme Application:** Scans the worker's data and auto-applies or drafts applications for e-Shram, Ayushman Bharat, and BOCW.
  - **Collective Action Trigger:** Anonymously logs grievances to RTI/PG Portal; triggers state action if 10+ similar reports are aggregated from the same site.

### Agent 5: Skill Builder & Score Master (Identity & Professional Reset)
**Target Problem:** The Skill Paradox (shortage of skilled labor amid surplus of unskilled labor), lack of verifiable history, loss of identity.
- **Voice Triggers:** *"Mera score batao"*, *"Skill sikhao"*, *"Proof bhejo"*
- **Core Capabilities:**
  - **Cryptographic Score Generation:** Processes the Supervisor's evening voice ratings (Agent B) to update the worker's on-chain Swaraj Score (0-1000).
  - **Micro-Learning:** Delivers daily 2-minute voice micro-lessons followed by verbal quizzes to upskill workers.
  - **Micro-Certificates:** Add verification tags to the worker's profile upon quiz completion.
  - **Zero-Knowledge Proofs (ZKP):** Generates a simple 8-character verification code or a secure short-link. Cultivates social recovery of their identity even if they lose their phone or physical documents.

---

## 4. Technical Implementation Guidelines

1. **State Management (`conversationState.js` / `messageState.js`)**
   - Each agent must support a Multi-Turn conversational flow.
   - If Agent 2 (Wage Protector) hears *"Paisa nahi mila"* but doesn't hear *how many days* are unpaid, it must suspend the state (`AWAITING_DAYS`) and prompt the user, rather than failing.

2. **LLM Parsing (`workerGroqService.js`)**
   - The Groq Prompts must be strictly sandboxed. Agent 4 should not hallucinate scheme data; it must be injected with Ground Truth RAG data from `data/eshram_worker.json`, `data/health_pension.json`, etc.
   - Outputs from the LLM must consistently return structured JSON (e.g., `extractToliRating`, `extractToliRegistration`).

3. **Blockchain Layer (`blockchainService.js`)**
   - All critical actions (Job logged by Agent 1, Wage paid by Agent 2, Skill verified by Agent 5) must emit an asynchronous transaction to the smart contract to build the immutable state.
