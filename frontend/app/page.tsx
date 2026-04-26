"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";

export default function Home() {
  const whatsappUrl = "https://wa.me/918884967397?text=Hi";

  const useCounter = (end: number, duration: number) => {
    const [count, setCount] = useState(0);
    useEffect(() => {
      let startTime: number;
      const step = (timestamp: number) => {
        if (!startTime) startTime = timestamp;
        const progress = Math.min((timestamp - startTime) / duration, 1);
        setCount(Math.floor(progress * end));
        if (progress < 1) window.requestAnimationFrame(step);
      };
      window.requestAnimationFrame(step);
    }, [end, duration]);
    return count;
  };

  const countWorkers = useCounter(1247, 2000);
  const countWages = useCounter(184, 2500);
  const countIncidents = useCounter(43, 1500);
  const countGrievances = useCounter(127, 2200);

  const agents = [
    {
      num: "01",
      name: "Job Finder",
      hindi: "Kaam Dhundo",
      desc: "Real-time chowk matching. Verified sites with guaranteed wage ranges. Age-bias-aware. Anti-gig-deactivation.",
      trigger: "\"Aaj kaam chahiye\"",
      color: "#E74C3C",
      bg: "#FFEDED",
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0016 9.5 6.5 6.5 0 109.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>
      )
    },
    {
      num: "02",
      name: "Wage Protector",
      hindi: "Paisa Suraksha",
      desc: "End-of-day wage logging. Dispute filing. Monthly earning summaries. Auto-reminder to contractor on violations.",
      trigger: "\"Paisa nahi mila\"",
      color: "#1ABC9C",
      bg: "#E8F8F5",
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z"/></svg>
      )
    },
    {
      num: "03",
      name: "Safety Guardian",
      hindi: "Suraksha & Swasthya",
      desc: "Heat & pollution alerts. Symptom triage with nearest clinic. SOS emergency routing. BOCW claim auto-generation.",
      trigger: "\"Accident hua\"",
      color: "#F39C12",
      bg: "#FEF5E7",
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3zm1 14h-2v-2h2v2zm0-4h-2V7h2v5z"/></svg>
      )
    },
    {
      num: "04",
      name: "Rights Advocate",
      hindi: "Haq & Shikayat",
      desc: "60-second Labour Code lessons. Collective RTI filing. Auto-scheme applications. Anonymous grievance portal.",
      trigger: "\"Grievance file karo\"",
      color: "#9B59B6",
      bg: "#F5EEF8",
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4z"/></svg>
      )
    },
    {
      num: "05",
      name: "Skill Builder",
      hindi: "Skill & Score",
      desc: "Supervisor voice ratings → blockchain Swaraj Score. Skill micro-certificates. Zero-knowledge proof sharing with contractors.",
      trigger: "\"Mera score batao\"",
      color: "#2980B9",
      bg: "#EBF5FB",
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z"/></svg>
      )
    },
  ];

  return (
    <>
      {/* Background dot grid */}
      <div className="page-bg-grid" />

      <nav className="navbar">
        <motion.a
          href="/"
          className="nav-brand"
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5 }}
        >
          <div className="nav-brand-icon">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
              <path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3z" />
            </svg>
          </div>
          Swaraj-ID
        </motion.a>

        <motion.ul
          className="nav-links"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
        >
          <li><a href="#agents">5 Agents</a></li>
          <li><a href="#how">How It Works</a></li>
          <li><a href="#impact">Impact</a></li>
          <li><a href="#features">Platform</a></li>
          <li><a href="/worker">Worker PWA</a></li>
          <li><a href="/dashboard">Judge Dashboard</a></li>
        </motion.ul>

        <motion.a
          href={whatsappUrl}
          target="_blank"
          rel="noreferrer"
          className="btn-primary"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, delay: 0.3 }}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
        >
          Try on WhatsApp →
        </motion.a>
      </nav>

      {/* ─── HERO ─────────────────────────────────────────────── */}
      <section className="hero-wrapper">
        <div className="hero">
          <div className="hero-bg-lines">
            <motion.div
              className="hero-bg-line line-1"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 2, ease: "easeOut" }}
            />
            <motion.div
              className="hero-bg-line line-2"
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 2, ease: "easeOut", delay: 0.3 }}
            />
          </div>

          <div className="hero-content">
            <motion.div
              className="hero-badge"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
            >
              <span className="badge-dot" />
              For India&apos;s 450 Million Informal Workers
            </motion.div>

            <motion.h1
              className="hero-title"
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1 }}
            >
              Your Work History<br />Belongs to <span>You.</span>
            </motion.h1>
            <motion.p
              className="hero-subtitle"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
            >
              5 AI voice agents on WhatsApp — no app, no forms, no literacy needed.
              Speak Hindi, Marathi or Bhojpuri. Get a blockchain-backed identity that
              contractors and labour inspectors can verify instantly.
            </motion.p>

            <motion.div
              className="hero-actions"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
            >
              <motion.a whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} href={whatsappUrl} target="_blank" rel="noreferrer" className="btn-primary">
                Start on WhatsApp →
              </motion.a>
              <motion.a whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} href="#agents" className="btn-ghost">
                See All 5 Agents
              </motion.a>
            </motion.div>

            <motion.div
              className="hero-trust-row"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.6 }}
            >
              <span className="trust-pill">⛓️ On-chain Swaraj Score</span>
              <span className="trust-pill">🌐 IVR + WhatsApp</span>
              <span className="trust-pill">🔒 BOCW Compliant</span>
            </motion.div>
          </div>

          <div className="hero-visual">
            <motion.div
              className="phone-wrapper"
              initial={{ opacity: 0, y: 80, rotate: -10 }}
              animate={{ opacity: 1, y: 0, rotate: -5 }}
              transition={{ type: "spring", stiffness: 50, damping: 20, delay: 0.4 }}
              whileHover={{ rotate: 0, y: -10 }}
            >
              <motion.div
                className="glass-float"
                style={{ top: '80px', left: '-110px' }}
                animate={{ y: [0, -10, 0] }}
                transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
              >
                <span className="gf-icon">✓</span> Profile Verified On-Chain
              </motion.div>

              <motion.div
                className="glass-float"
                style={{ bottom: '160px', right: '-120px' }}
                animate={{ y: [0, 10, 0] }}
                transition={{ repeat: Infinity, duration: 3.5, ease: "easeInOut", delay: 1 }}
              >
                <span className="gf-icon">💰</span> ₹800 / day Secured
              </motion.div>

              <motion.div
                className="glass-float"
                style={{ bottom: '60px', left: '-80px' }}
                animate={{ y: [0, -8, 0] }}
                transition={{ repeat: Infinity, duration: 5, ease: "easeInOut", delay: 0.5 }}
              >
                <span className="gf-icon">🏆</span> Swaraj Score: 847
              </motion.div>

              <div className="phone-mockup">
                <div className="phone-notch"></div>
                <div className="wa-header">
                  <div className="wa-avatar">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z" /></svg>
                  </div>
                  <div className="wa-info">
                    <span className="wa-name">Swaraj-ID</span>
                    <span className="wa-status">● Online — 5 Agents Active</span>
                  </div>
                </div>
                <div className="wa-chat">
                  <motion.div className="msg msg-out" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.0 }}>
                    Aaj kaam chahiye
                    <span className="msg-time">10:00 AM</span>
                  </motion.div>
                  <motion.div className="msg msg-in" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 2.2 }}>
                    Namaste Ramesh ji! Andheri East mein Masonry ka kaam hai. ₹800/day. Aapka Swaraj Score 847 — top 5%. YES bhejein.
                    <span className="msg-time">10:01 AM</span>
                  </motion.div>
                  <motion.div className="msg msg-out" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 3.4 }}>
                    YES
                    <span className="msg-time">10:02 AM</span>
                  </motion.div>
                  <motion.div className="msg msg-in" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 4.5 }}>
                    ✅ Kaam confirm. Aadhaar verify karne ke liye 12 digit number bhejein.
                    <span className="msg-time">10:02 AM</span>
                  </motion.div>
                </div>
                <div className="wa-input-area">
                  <div className="wa-input-pill">Message...</div>
                  <div className="wa-mic">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 14c1.66 0 2.99-1.34 2.99-3L15 5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5.3-3c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.48 6-3.3 6-6.72h-1.7z" /></svg>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>

        {/* Cards strip */}
        <div className="cards-cutout-container">
          <div className="cards-container">
            {[
              { icon: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0016 9.5 6.5 6.5 0 109.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>, t: "Job Finder", d: "Skill-matched job alerts daily" },
              { icon: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z"/></svg>, t: "Wage Protector", d: "Log work. Dispute unpaid wages." },
              { icon: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3zm1 14h-2v-2h2v2zm0-4h-2V7h2v5z"/></svg>, t: "Safety Guardian", d: "Heat, SOS & PPE alerts, 24/7" },
            ].map((c, i) => (
              <motion.div key={i} className="card" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5, delay: i * 0.1 }} whileHover={{ y: -8, scale: 1.02 }}>
                <div className="card-icon">{c.icon}</div>
                <div className="card-title">{c.t}</div>
                <div className="card-desc">{c.d}</div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── 5 AGENTS ───────────────────────────────────────────── */}
      <section className="section agents-section" id="agents">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={{ duration: 0.6 }}
        >
          <div className="section-label">THE 5 VOICE AGENTS</div>
          <h2 className="section-title">One Number. Five Expert Voices.</h2>
          <p className="section-desc">
            Speak naturally. The AI routes your query to the right agent. No menus.
            No downloads. Just your voice and your rights.
          </p>
        </motion.div>

        <div className="agents-grid">
          {agents.map((a, i) => (
            <motion.div
              key={a.num}
              className="agent-card"
              style={{ "--agent-color": a.color, "--agent-bg": a.bg } as React.CSSProperties}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
              whileHover={{ y: -6 }}
            >
              <div className="agent-num">{a.num}</div>
              <div className="agent-icon-wrap">{a.icon}</div>
              <div className="agent-name">{a.name}</div>
              <div className="agent-hindi">{a.hindi}</div>
              <p className="agent-desc">{a.desc}</p>
              <div className="agent-trigger">{a.trigger}</div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ─── HOW IT WORKS ──────────────────────────────────────── */}
      <section className="how-section" id="how">
        <div className="how-inner">
          <motion.div
            className="how-header"
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
          >
            <div className="section-label" style={{ color: "var(--green-bright)" }}>HOW IT WORKS</div>
            <h2 className="section-title" style={{ color: "#fff" }}>From Voice Note to Verified Identity</h2>
          </motion.div>

          <div className="how-steps">
            {[
              { step: "1", title: "Worker sends a voice note", body: "In Hindi, Marathi, or Bhojpuri on WhatsApp — or calls the toll-free IVR. No literacy required. No smartphone required." },
              { step: "2", title: "Groq AI transcribes & routes", body: "Llama 3.3 70B detects intent and dispatches to the right agent — Job Finder, Wage Protector, Safety Guardian, Rights Advocate, or Skill Builder." },
              { step: "3", title: "Agent responds & records", body: "The agent resolves the request — books a job, files a dispute, sends an SOS, checks scheme eligibility — and logs it to MongoDB." },
              { step: "4", title: "Swaraj Score updated on-chain", body: "Every supervisor rating, job completion, and grievance anchors a cryptographic proof on the Sepolia blockchain. The score is the worker's portable reputation." },
            ].map((s, i) => (
              <motion.div
                key={s.step}
                className="how-step"
                initial={{ opacity: 0, x: -30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.12 }}
              >
                <div className="how-step-num">{s.step}</div>
                <div className="how-step-body">
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── PLATFORM FEATURES ─────────────────────────────────── */}
      <section className="section" id="features">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={{ duration: 0.6 }}
        >
          <div className="section-label">THE PLATFORM</div>
          <h2 className="section-title">Built for Phones That Cost ₹3,000</h2>
          <p className="section-desc">
            Every design decision serves India&apos;s real constraints — 2G data, feature phones, regional accents, zero digital literacy.
          </p>
        </motion.div>

        <div className="features-grid">
          {[
            {
              icon: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm0 10.99h7c-.53 4.12-3.28 7.79-7 8.94V12H5V6.3l7-3.11v8.8z"/></svg>,
              title: "Self-Sovereign Identity",
              body: "Blockchain wallet derived from phone number. No seed phrase. No crypto knowledge needed. Workers own their history — not contractors, not platforms.",
            },
            {
              icon: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zm6.93 6h-2.95c-.32-1.25-.78-2.45-1.38-3.56 1.84.63 3.37 1.91 4.33 3.56zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14C4.1 13.36 4 12.69 4 12s.1-1.36.26-2h3.38c-.08.66-.14 1.32-.14 2 0 .68.06 1.34.14 2H4.26zm.82 2h2.95c.32 1.25.78 2.45 1.38 3.56-1.84-.63-3.37-1.9-4.33-3.56zm2.95-8H5.08c1.96-1.66 3.49-2.93 4.33-3.56C8.81 5.55 8.35 6.75 8.03 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66c-.09-.66-.16-1.32-.16-2 0-.68.07-1.35.16-2h4.68c.09.65.16 1.32.16 2 0 .68-.07 1.34-.16 2zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95c-.96 1.65-2.49 2.93-4.33 3.56zM16.36 14c.08-.66.14-1.32.14-2 0-.68-.06-1.34-.14-2h3.38c.16.64.26 1.31.26 2s-.1 1.36-.26 2h-3.38z"/></svg>,
              title: "WhatsApp + Toll-Free IVR",
              body: "No app install. Works on WhatsApp for Android users and a plain toll-free call for feature-phone users. Voice-first, always.",
            },
            {
              icon: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z"/></svg>,
              title: "New Labour Codes Enforced",
              body: "Aware of every clause in the 2025 Labour Codes — fixed-term norms, layoff thresholds, strike notice rules. Workers get 60-second voice lessons on their rights.",
            },
            {
              icon: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>,
              title: "Fraud-Proof Reputation",
              body: "Nightly cron jobs detect bulk perfect ratings and colluding supervisors. Only clean, timestamped ratings shape the Swaraj Score.",
            },
          ].map((f, i) => (
            <motion.div
              key={i}
              className="feature-item"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: i * 0.1 }}
            >
              <div className="feature-icon-wrap">{f.icon}</div>
              <div className="feature-text">
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ─── IMPACT ─────────────────────────────────────────────── */}
      <section className="impact-section" id="impact">
        <div className="impact-bg-grid" />
        <div className="impact-header">
          <motion.div className="section-label" style={{ color: "var(--green-bright)", marginBottom: 12 }}
            initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>LIVE IMPACT NUMBERS</motion.div>
          <motion.h2
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
          >Every Voice Note. Every Day. Counted.</motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.2 }}
          >City-wide metrics, safety score distributions, heatmaps, and labour violations — tracked in real time.</motion.p>
        </div>

        <div className="impact-grid">
          {[
            { num: countWorkers.toLocaleString(), label: "Workers Protected Today", sub: "Across active Mumbai sites" },
            { num: `₹${countWages}L`, label: "Wages Secured This Month", sub: "Verified via dispute resolution" },
            { num: countIncidents, label: "Safety Incidents Recorded", sub: "With BOCW claims auto-filed" },
            { num: countGrievances, label: "Grievances Filed", sub: "Anonymous + collective RTI" },
          ].map((s, i) => (
            <motion.div
              key={i}
              className="impact-stat"
              initial={{ opacity: 0, scale: 0.85 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: i * 0.15 }}
              whileHover={{ scale: 1.03 }}
            >
              <div className="impact-number">{s.num}</div>
              <div className="impact-label">{s.label}</div>
              <div className="impact-sub">{s.sub}</div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ─── CTA ────────────────────────────────────────────────── */}
      <section className="footer-cta">
        <div className="footer-cta-grid" />
        <motion.div
          className="footer-cta-inner"
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
        >
          <div className="cta-badge">🇮🇳 Made for Bharat</div>
          <h2>Every Worker Deserves a<br />Professional History.</h2>
          <p>
            450 million lives. One number. Send a voice note in Hindi and own your work.
            No forms. No middlemen. No more wage theft.
          </p>
          <div className="cta-actions">
            <motion.a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="btn-cta-primary"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
            >
              Start on WhatsApp →
            </motion.a>
            <motion.a
              href="#agents"
              className="btn-cta-ghost"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
            >
              Explore Agents
            </motion.a>
          </div>
          <div className="footer-note">
            Works on ₹3,000 Android phones · Hindi · Marathi · Bhojpuri · IVR
          </div>
        </motion.div>
      </section>
    </>
  );
}
