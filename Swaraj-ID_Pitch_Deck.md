---
title: "Swaraj-ID: Empowering India's 450 Million Informal Workers"
subtitle: "Voice-First, Blockchain-Backed Professional Identity"
author: "Team AfterMath / Swaraj"
---

# 🗣️ Swaraj-ID Pitch Deck & Technical Architecture

## Slide 1: The Hook & Vision
**Title:** Your Work History Belongs to You.
**The Shocking Reality:** In India, 450 million informal workers build our cities, lay our roads, and drive our economy. Yet, they suffer from the **"Professional Reset."** 
Every time a worker moves to a new city or site, their years of hard-earned skill and reputation vanish. They are treated as unskilled beginners and forced to accept baseline wages.

**The Vision:** We are giving every informal worker a **Self-Sovereign, Blockchain-Backed Professional Identity**—without requiring them to download an app, own a smartphone, or even know how to read.

---

## Slide 2: The Core Problem
**Why existing solutions fail:**
1. **Digital Divide:** Most apps require smartphones, 4G, and digital literacy. Informal workers often have ₹3,000 feature phones and 2G connectivity.
2. **Language & Literacy:** Apps demand perfectly spelled English or Hindi. Workers prefer regional spoken dialects (Bhojpuri, Marathi, Hindi).
3. **Trust Deficit:** "Skill certificates" are easily forged or controlled by middlemen. Contractors don't trust them.

---

## Slide 3: The Solution - Swaraj-ID
**Title:** Zero-Friction. Voice-First. Blockchain-Secured.

Swaraj-ID is an intelligent ecosystem that operates entirely over **WhatsApp and Toll-Free IVR (Voice Calls).**
- **Speak Naturally:** Workers speak into WhatsApp or a phone call in their native tongue.
- **5 Expert AI Agents:** Groq + Llama 3.3 routes the audio to specialized AI agents to handle jobs, wages, safety, rights, and skills.
- **Swaraj Score:** Every successful job and clean safety record builds an immutable, on-chain **Swaraj Score**—a portable reputation they can share with any contractor via a simple 8-digit code.

---

## Slide 4: Meet the 5 AI Voice Agents
Workers have 5 dedicated advocates behind one single phone number:

1. 👷 **Job Finder (Kaam Dhundo):** Matches workers to verified jobs in their area with guaranteed wage ranges.
2. 💰 **Wage Protector (Paisa Suraksha):** End-of-day wage logging and automated dispute filing for unpaid wages.
3. 🛡️ **Safety Guardian (Suraksha & Swasthya):** Real-time heat/pollution alerts, SOS routing, and BOCW scheme claims.
4. ⚖️ **Rights Advocate (Haq & Shikayat):** 60-second audio lessons on the 2025 Labour Codes and anonymous grievance filing.
5. 🏆 **Skill Builder (Skill & Score):** Supervisor voice-ratings converted into immutable blockchain skill badges.

---

## Slide 5: The "Swaraj Engine" (Tech Architecture)
**Title:** Built for Scale, Speed, and Zero-Knowledge Proofs

Our technology stack bridging the physical chowk with Web3:
- **Interface:** Twilio WhatsApp Webhook & Twilio Voice Webhook. No app downloads.
- **Speech-to-Text:** Groq `whisper-large-v3-turbo` for instantaneous transcription of noisy, regional audio.
- **Intent Engine \& Extraction:** Groq `llama-3.3-70b-versatile` + LangChain to extract deeply structured JSON (Supervisor ratings, job intents) from unstructured voice notes.
- **Backend & Database:** Node.js / Express.js alongside MongoDB for state management, session handling, and queue-based job allocation.
- **Blockchain Identity:** Polygon Edge testnet (`ethers.js` + `SwarajID.sol`). Generates a deterministic wallet `HMAC-SHA256(phone + secret)` for the worker. Ratings are anchored on-chain for tamper-proof verification.
- **Frontend PWA:** Next.js based Progressive Web App for the "Contractor Verification Dashboard" and the worker's shareable public profile (optimized for low bandwidth).

---

## Slide 6: The User Flow (How It Works)

1. **The Registration (Zero-Touch):** A Supervisor sends a WhatsApp voice note: *"Naya gang register karna hai. Raju 9876543210..."* The backend automatically generates an on-chain wallet for Raju.
2. **The Rating (Audio Proof):** Post-shift, the Supervisor leaves a voice note: *"Raju did great concrete pouring today. 90/100."* Groq extracts the data, MongoDB updates the profile, and Polygon secures the transaction hash.
3. **The Payoff (Upward Mobility):** Next month, Raju goes to a new contractor. He shares his Swaraj-ID code. The contractor messages the code to the bot and receives: *"✅ Verified Worker: Raju. Top Skill: Concrete Pouring (90/100). Recommended Wage: ₹1,000/day."* 
**Result:** Raju secures skilled wages instantly.

---

## Slide 7: Fraud Prevention & Trust
Building a decentralized reputation system requires extreme anti-gaming measures:
- **Nightly Cron Audits:** Automated Node.js scripts scan MongoDB for statistical anomalies (e.g., a supervisor giving perfect 100s to 50 workers in 2 minutes) and quarantines suspicious blocks.
- **Aadhaar Verification Integration:** Used as a final handshake for high-value job allocations to ensure the person at the site matches the on-chain profile.
- **Fair Allocation Queue:** Job distribution algorithms prevent the same workers from monopolizing gigs, ensuring equitable distribution of labor opportunities.

---

## Slide 8: Impact & The Future
- **End Wage Theft:** Immutable logs of shift starts and ends prevent contractors from denying worked days.
- **Empowerment through Data:** We reverse the power dynamic. The data belongs to the worker, secured cryptographically, shareable selectively via Zero-Knowledge principles.
- **Market Sizing:** Starting with Mumbai's construction sector, scaling to agricultural migrants, gig workers, and domestic helpers pan-India.

**Swaraj-ID. 450 million lives. One number. Total Worker Sovereignty.**
