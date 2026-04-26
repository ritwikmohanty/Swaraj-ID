"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    ArrowLeft,
    Share2,
    Shield,
    Zap,
    HardHat,
    Wrench,
    Award,
    TrendingUp,
    Calendar,
    User,
    ChevronRight,
    Star,
    Clock,
    BadgeCheck,
    Flame,
    Target,
} from "lucide-react";
import "./worker.css";

export default function WorkerPWA() {
    const [lang, setLang] = useState("hi");
    const [score, setScore] = useState(0);
    const [safetyScore, setSafetyScore] = useState(0);
    const [activeSkill, setActiveSkill] = useState<number | null>(null);

    // Animation for the score
    useEffect(() => {
        const timer = setTimeout(() => {
            setScore(82);
            setSafetyScore(90);
        }, 300);
        return () => clearTimeout(timer);
    }, []);

    const t = {
        hi: {
            alert: "Aaj bahut tez garmi hai. Paani piyo.",
            proof: "Aapka kaam proof hai",
            skills: "Aapke Skills",
            timeline: "Aapka Itihas",
            share: "Proof Share Karo",
            safetyTooltip: "Yeh aapki site safety ka record hai",
            scoreTitle: "Swaraj Score",
        },
        mr: {
            alert: "आज खूप उष्णता आहे. पाणी प्या.",
            proof: "तुमचा कामाचा पुरावा",
            skills: "तुमचे कौशल्य",
            timeline: "तुमचा इतिहास",
            share: "पुरावा शेअर करा",
            safetyTooltip: "ही तुमची साईट सुरक्षा नोंद आहे",
            scoreTitle: "स्वराज स्कोअर",
        },
        en: {
            alert: "Extreme heat alert today. Drink water.",
            proof: "Your Work is Your Proof",
            skills: "Your Skills",
            timeline: "Your History",
            share: "Share Proof",
            safetyTooltip: "This is your site safety record",
            scoreTitle: "Swaraj Score",
        },
    }[lang] as any;

    const shareProof = () => {
        const code = "A1B2C3D4";
        const text = encodeURIComponent(`Namaste, mera Swaraj-ID verification code hai: ${code}. Aap is link par mera kaam dekh sakte hain: https://swaraj.id/verify`);
        window.open(`https://wa.me/?text=${text}`, "_blank");
    };

    const getStrokeDashArray = (value: number) => {
        return `${value}, 100`;
    };

    const getScoreColor = (value: number) => {
        if (value < 40) return "red";
        if (value <= 70) return "amber";
        return "green";
    };

    const getScoreGrade = (value: number) => {
        if (value >= 90) return "A+";
        if (value >= 80) return "A";
        if (value >= 70) return "B+";
        if (value >= 60) return "B";
        return "C";
    };

    const skills = [
        { name: "Concrete Pouring", score: 88, icon: HardHat, gold: true, sessions: 24, lastRated: "28 Feb" },
        { name: "Electrical Wiring", score: 92, icon: Zap, gold: true, sessions: 31, lastRated: "02 Jan" },
        { name: "Scaffolding", score: 78, icon: Target, gold: false, sessions: 18, lastRated: "15 Feb" },
        { name: "Welding", score: 70, icon: Flame, gold: false, sessions: 12, lastRated: "20 Dec" },
    ];

    const timeline = [
        { date: "28 Feb 2026", skill: "Concrete Pouring", score: 85, supervisor: "R.K.", site: "#1a2b", color: "green" as const },
        { date: "15 Feb 2026", skill: "Scaffolding", score: 68, supervisor: "M.S.", site: "#9f4c", color: "amber" as const },
        { date: "02 Jan 2026", skill: "Electrical Wiring", score: 92, supervisor: "V.P.", site: "#3e21", color: "green" as const },
    ];

    const stagger = {
        hidden: { opacity: 0 },
        show: {
            opacity: 1,
            transition: { staggerChildren: 0.08, delayChildren: 0.1 },
        },
    };

    const fadeUp = {
        hidden: { opacity: 0, y: 20 },
        show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] } },
    };

    return (
        <div className="w-pwa">
            {/* Ambient background */}
            <div className="w-ambient" />
            <div className="w-grain" />

            {/* Header */}
            <motion.header
                className="w-header"
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
            >
                <a href="/" className="w-back">
                    <ArrowLeft size={18} strokeWidth={2.5} />
                    <span>Back</span>
                </a>
                <div className="w-lang-group">
                    {["hi", "mr", "en"].map((l) => (
                        <button
                            key={l}
                            className={`w-lang-btn ${lang === l ? "active" : ""}`}
                            onClick={() => setLang(l)}
                        >
                            {l.toUpperCase()}
                        </button>
                    ))}
                </div>
            </motion.header>

            <div className="w-content">
                {/* Hero Card */}
                <motion.section
                    className="w-hero-card"
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                >
                    <div className="w-hero-glow" />

                    <div className="w-hero-top">
                        {/* Profile */}
                        <div className="w-profile">
                            <div className="w-avatar">
                                <User size={32} strokeWidth={1.5} />
                                <div className="w-avatar-badge">
                                    <BadgeCheck size={14} />
                                </div>
                            </div>
                            <div className="w-profile-info">
                                <h1 className="w-name">Raju Mistri</h1>
                                <span className="w-id">SID-RJU-8821</span>
                                <div className="w-verified-tag">
                                    <Shield size={12} />
                                    Blockchain Verified
                                </div>
                            </div>
                        </div>

                        {/* Score Rings */}
                        <div className="w-scores">
                            <div className="w-main-score">
                                <svg viewBox="0 0 36 36" className="w-ring-svg">
                                    <path
                                        className="w-ring-bg"
                                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                    />
                                    <path
                                        className={`w-ring-fill ${getScoreColor(score)}`}
                                        strokeDasharray={getStrokeDashArray(score)}
                                        d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                    />
                                </svg>
                                <div className="w-ring-label">
                                    <span className="w-ring-value">{score}</span>
                                    <span className="w-ring-max">/100</span>
                                </div>
                            </div>

                            <div className="w-score-meta">
                                <div className="w-score-title">{t.scoreTitle}</div>
                                <div className="w-score-grade">Grade {getScoreGrade(score)}</div>
                                <div className="w-score-proof">{t.proof}</div>
                            </div>

                            <div className="w-safety-pill" title={t.safetyTooltip}>
                                <div className="w-safety-ring">
                                    <svg viewBox="0 0 36 36" className="w-ring-svg small">
                                        <path
                                            className="w-ring-bg"
                                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                        />
                                        <path
                                            className={`w-ring-fill ${getScoreColor(safetyScore)}`}
                                            strokeDasharray={getStrokeDashArray(safetyScore)}
                                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                        />
                                    </svg>
                                    <span className="w-safety-val">{safetyScore}</span>
                                </div>
                                <div className="w-safety-info">
                                    <span className="w-safety-label">Safety</span>
                                    <span className="w-safety-sub">Record</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Stats Row */}
                    <div className="w-stats-row">
                        <div className="w-stat">
                            <Award size={16} />
                            <div>
                                <span className="w-stat-value">4</span>
                                <span className="w-stat-label">Skills</span>
                            </div>
                        </div>
                        <div className="w-stat-divider" />
                        <div className="w-stat">
                            <TrendingUp size={16} />
                            <div>
                                <span className="w-stat-value">85</span>
                                <span className="w-stat-label">Avg Rating</span>
                            </div>
                        </div>
                        <div className="w-stat-divider" />
                        <div className="w-stat">
                            <Calendar size={16} />
                            <div>
                                <span className="w-stat-value">28 Feb</span>
                                <span className="w-stat-label">Last Rated</span>
                            </div>
                        </div>
                        <div className="w-stat-divider" />
                        <div className="w-stat">
                            <Clock size={16} />
                            <div>
                                <span className="w-stat-value">85</span>
                                <span className="w-stat-label">Sessions</span>
                            </div>
                        </div>
                    </div>
                </motion.section>

                {/* Skills Grid */}
                <motion.section
                    className="w-section"
                    variants={stagger}
                    initial="hidden"
                    animate="show"
                >
                    <motion.div className="w-section-header" variants={fadeUp}>
                        <h2 className="w-section-title">
                            <Star size={20} />
                            {t.skills}
                        </h2>
                        <span className="w-section-count">{skills.length} Certified</span>
                    </motion.div>

                    <div className="w-skills-grid">
                        {skills.map((skill, i) => {
                            const Icon = skill.icon;
                            return (
                                <motion.div
                                    key={i}
                                    className={`w-skill-card ${skill.gold ? "gold" : ""} ${activeSkill === i ? "expanded" : ""}`}
                                    variants={fadeUp}
                                    onClick={() => setActiveSkill(activeSkill === i ? null : i)}
                                    whileHover={{ y: -4 }}
                                    whileTap={{ scale: 0.98 }}
                                >
                                    <div className="w-skill-top">
                                        <div className={`w-skill-icon ${skill.gold ? "gold" : ""}`}>
                                            <Icon size={20} strokeWidth={2} />
                                        </div>
                                        <div className="w-skill-score-ring">
                                            <svg viewBox="0 0 36 36" className="w-mini-ring">
                                                <path
                                                    className="w-mini-bg"
                                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                                />
                                                <path
                                                    className={`w-mini-fill ${getScoreColor(skill.score)}`}
                                                    strokeDasharray={getStrokeDashArray(skill.score)}
                                                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                                                />
                                            </svg>
                                            <span className="w-mini-val">{skill.score}</span>
                                        </div>
                                    </div>
                                    <div className="w-skill-body">
                                        <span className="w-skill-name">{skill.name}</span>
                                        {skill.gold && (
                                            <span className="w-gold-badge">
                                                <Award size={11} /> Gold
                                            </span>
                                        )}
                                    </div>
                                    <AnimatePresence>
                                        {activeSkill === i && (
                                            <motion.div
                                                className="w-skill-expand"
                                                initial={{ height: 0, opacity: 0 }}
                                                animate={{ height: "auto", opacity: 1 }}
                                                exit={{ height: 0, opacity: 0 }}
                                                transition={{ duration: 0.25 }}
                                            >
                                                <div className="w-skill-detail">
                                                    <span>{skill.sessions} sessions</span>
                                                    <span>Last: {skill.lastRated}</span>
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                    <div className="w-skill-chevron">
                                        <ChevronRight size={14} style={{ transform: activeSkill === i ? "rotate(90deg)" : "none", transition: "transform 0.2s" }} />
                                    </div>
                                </motion.div>
                            );
                        })}
                    </div>
                </motion.section>

                {/* Timeline */}
                <motion.section
                    className="w-section"
                    variants={stagger}
                    initial="hidden"
                    animate="show"
                >
                    <motion.div className="w-section-header" variants={fadeUp}>
                        <h2 className="w-section-title">
                            <Clock size={20} />
                            {t.timeline}
                        </h2>
                    </motion.div>

                    <div className="w-timeline">
                        {timeline.map((item, i) => (
                            <motion.div key={i} className="w-tl-item" variants={fadeUp}>
                                <div className="w-tl-line">
                                    <div className={`w-tl-dot ${item.color}`} />
                                    {i < timeline.length - 1 && <div className="w-tl-connector" />}
                                </div>
                                <div className="w-tl-card">
                                    <div className="w-tl-top">
                                        <span className="w-tl-date">{item.date}</span>
                                        <span className={`w-tl-score ${item.color}`}>{item.score}</span>
                                    </div>
                                    <div className="w-tl-title">{item.skill}</div>
                                    <div className="w-tl-meta">
                                        <User size={12} />
                                        Sup. {item.supervisor} • Site {item.site}
                                    </div>
                                </div>
                            </motion.div>
                        ))}
                    </div>
                </motion.section>
            </div>

            {/* Share Button (Fixed Bottom) */}
            <motion.div
                className="w-fixed-bottom"
                initial={{ opacity: 0, y: 40 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.8, duration: 0.5 }}
            >
                <button className="w-btn-share" onClick={shareProof}>
                    <Share2 size={20} strokeWidth={2.5} />
                    {t.share}
                </button>
            </motion.div>
        </div>
    );
}
