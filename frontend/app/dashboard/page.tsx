"use client";

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import './dashboard.css';
import {
    BarChart, Bar, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer,
    LineChart, Line, CartesianGrid, Legend, AreaChart, Area
} from 'recharts';
import {
    Activity, Users, FileText, ArrowLeft, AlertTriangle, Shield,
    TrendingUp, MapPin, Zap, Radio, ChevronRight, ExternalLink,
    BarChart3, Table2, Clock, Eye
} from 'lucide-react';
import Map, { Marker, Popup } from 'react-map-gl/mapbox';
import 'mapbox-gl/dist/mapbox-gl.css';

// MOCK DATA
const INITIAL_STATS = { workers: 1247, wages: 18.4, incidents: 43, grievances: 127 };

const SCORE_DATA = [
    { range: '0-20', past: 120, current: 40 },
    { range: '21-40', past: 300, current: 80 },
    { range: '41-60', past: 500, current: 200 },
    { range: '61-80', past: 200, current: 600 },
    { range: '81-100', past: 50, current: 450 },
];

const VIOLATION_DATA = [
    { day: '1', detected: 10, resolved: 2 },
    { day: '5', detected: 15, resolved: 5 },
    { day: '10', detected: 20, resolved: 12 },
    { day: '15', detected: 25, resolved: 18 },
    { day: '20', detected: 22, resolved: 20 },
    { day: '25', detected: 18, resolved: 18 },
    { day: '30', detected: 14, resolved: 14 },
];

const LEADERBOARD = [
    { site: "L&T Sea Link Proj", score: 92, incidents: 0, compliance: "98%", status: "Safe Site" },
    { site: "Godrej Vikhroli", score: 88, incidents: 1, compliance: "95%", status: "Safe Site" },
    { site: "Metro Line 3 BKC", score: 76, incidents: 3, compliance: "82%", status: "Warning" },
    { site: "Dharavi Redevelopment", score: 62, incidents: 8, compliance: "65%", status: "Critical" },
    { site: "Navi Mumbai Airport", score: 85, incidents: 2, compliance: "90%", status: "Safe Site" },
];

const MOCK_EVENTS = [
    "Worker in Dharavi reported heat symptoms — clinic suggested.",
    "Toli of 6 rated 91/100 in Kurla site.",
    "Wage violation flagged — auto reminder sent to contractor.",
    "SOS resolved — Sion hospital.",
    "New 15 workers registered via Supervisor Voice.",
    "BOCW application auto-filed for Shyam Prakash."
];

// Map Dots (Simulating Mumbai areas using real lat/lng coordinates)
const INITIAL_MAP_DOTS = [
    { id: 1, name: "Dharavi Redevelopment", lat: 19.0402, lng: 72.8553, safe: true, temp: 32, pop: 120 },
    { id: 2, name: "BKC Metro Project", lat: 19.0645, lng: 72.8656, safe: true, temp: 33, pop: 340 },
    { id: 3, name: "Kurla Residential", lat: 19.0728, lng: 72.8797, safe: false, temp: 35, pop: 80, alert: "Heat Risk" },
    { id: 4, name: "Worli Sea Face", lat: 19.0069, lng: 72.8156, safe: true, temp: 31, pop: 210 },
    { id: 5, name: "Andheri East Comm.", lat: 19.1136, lng: 72.8697, safe: true, temp: 32, pop: 150 },
    { id: 6, name: "Navi Mumbai Bridge", lat: 19.0330, lng: 73.0297, safe: true, temp: 33, pop: 450 },
    { id: 7, name: "Goregaon Heights", lat: 19.1663, lng: 72.8526, safe: true, temp: 32, pop: 95 },
];

const MAPBOX_TOKEN = "";

/* ── Custom chart tooltip ────────────────────────────────────── */
const ChartTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    return (
        <div className="d-chart-tooltip">
            <div className="d-tooltip-label">{label}</div>
            {payload.map((p: any, i: number) => (
                <div key={i} className="d-tooltip-row">
                    <span className="d-tooltip-dot" style={{ background: p.color }} />
                    <span className="d-tooltip-name">{p.name}</span>
                    <span className="d-tooltip-val">{p.value}</span>
                </div>
            ))}
        </div>
    );
};

/* ── Stat counter cards ──────────────────────────────────────── */
const statCards = [
    { key: 'workers', label: 'Workers Protected', icon: Users, color: '#10b981', prefix: '' },
    { key: 'wages', label: 'Wages Secured', icon: TrendingUp, color: '#3b82f6', prefix: '₹', suffix: ' Lakh' },
    { key: 'incidents', label: 'Incidents', icon: AlertTriangle, color: '#f59e0b', prefix: '' },
    { key: 'grievances', label: 'Grievances Filed', icon: FileText, color: '#8b5cf6', prefix: '' },
] as const;

export default function JudgeDashboard() {
    const [activeTab, setActiveTab] = useState('live'); // live or grievance
    const [events, setEvents] = useState([MOCK_EVENTS[0], MOCK_EVENTS[1]]);
    const [mapDots, setMapDots] = useState(INITIAL_MAP_DOTS);
    const [stats, setStats] = useState(INITIAL_STATS);
    const [hoveredDot, setHoveredDot] = useState<any>(null);
    const [viewState, setViewState] = useState({
        longitude: 72.8777,
        latitude: 19.0760, // Mumbai coordinates
        zoom: 11
    });

    // Simulate incoming events
    useEffect(() => {
        const timer = setInterval(() => {
            setEvents(prev => {
                const nextEvent = MOCK_EVENTS[Math.floor(Math.random() * MOCK_EVENTS.length)];
                return [nextEvent, ...prev].slice(0, 8); // Keep last 8
            });
            // Gently increment stats
            setStats(s => ({ ...s, workers: s.workers + Math.floor(Math.random() * 3) }));
        }, 4500);
        return () => clearInterval(timer);
    }, []);

    const triggerHeatAlert = () => {
        setMapDots(prev => prev.map((d, i) => i === 1 ? { ...d, safe: false, alert: 'CRITICAL HEAT EMENGECY', temp: 39 } : d));
        setEvents(prev => ["🚨 CRITICAL HEAT ALERT: BKC Metro Project. Water stations mobilized.", ...prev]);
        setStats(s => ({ ...s, incidents: s.incidents + 1 }));
    };

    const fadeUp = {
        hidden: { opacity: 0, y: 20 },
        show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] } },
    };

    const stagger = {
        hidden: { opacity: 0 },
        show: { opacity: 1, transition: { staggerChildren: 0.06, delayChildren: 0.05 } },
    };

    const getStatusStyle = (status: string) => {
        if (status === 'Safe Site') return { bg: 'rgba(16, 185, 129, 0.08)', color: '#059669', border: 'rgba(16, 185, 129, 0.15)' };
        if (status === 'Critical') return { bg: 'rgba(239, 68, 68, 0.08)', color: '#dc2626', border: 'rgba(239, 68, 68, 0.15)' };
        return { bg: 'rgba(245, 158, 11, 0.08)', color: '#d97706', border: 'rgba(245, 158, 11, 0.15)' };
    };

    return (
        <div className="d-dashboard">
            {/* Ambient bg */}
            <div className="d-ambient" />
            <div className="d-grain" />

            {/* Header */}
            <motion.header
                className="d-header"
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
            >
                <div className="d-header-left">
                    <a href="/" className="d-back">
                        <ArrowLeft size={18} strokeWidth={2.5} />
                        <span>Back</span>
                    </a>
                    <div className="d-title-group">
                        <div className="d-title-icon">
                            <Activity size={20} strokeWidth={2.5} />
                        </div>
                        <div>
                            <h1 className="d-title">Swaraj-ID Live Operations</h1>
                            <span className="d-subtitle">Real-time command centre • Mumbai Region</span>
                        </div>
                    </div>
                </div>
                <div className="d-header-right">
                    <div className="d-live-badge">
                        <span className="d-pulse" />
                        LIVE
                    </div>
                </div>
            </motion.header>

            {/* Stats Row */}
            <motion.section
                className="d-stats-grid"
                variants={stagger}
                initial="hidden"
                animate="show"
            >
                {statCards.map(({ key, label, icon: Icon, color, prefix, ...rest }) => (
                    <motion.div key={key} className="d-stat-card" variants={fadeUp}>
                        <div className="d-stat-icon" style={{ background: `${color}12`, color }}>
                            <Icon size={20} strokeWidth={2} />
                        </div>
                        <div className="d-stat-body">
                            <span className="d-stat-label">{label}</span>
                            <span className="d-stat-value">
                                {prefix}{typeof stats[key as keyof typeof stats] === 'number'
                                    ? stats[key as keyof typeof stats].toLocaleString()
                                    : stats[key as keyof typeof stats]}
                                {'suffix' in rest ? (rest as any).suffix : ''}
                            </span>
                        </div>
                        <div className="d-stat-accent" style={{ background: color }} />
                    </motion.div>
                ))}
            </motion.section>

            {/* Charts Row */}
            <motion.div
                className="d-charts-row"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2, duration: 0.5 }}
            >
                {/* Area Chart */}
                <div className="d-panel d-chart-panel">
                    <div className="d-panel-head">
                        <div className="d-panel-title-group">
                            <BarChart3 size={16} className="d-panel-icon" />
                            <h3 className="d-panel-title">Score Distribution</h3>
                        </div>
                        <span className="d-panel-badge">Before vs After</span>
                    </div>
                    <div className="d-chart-container">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={SCORE_DATA} margin={{ top: 8, right: 24, left: -12, bottom: 0 }}>
                                <defs>
                                    <linearGradient id="gPast" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#94a3b8" stopOpacity={0.3} />
                                        <stop offset="100%" stopColor="#94a3b8" stopOpacity={0.02} />
                                    </linearGradient>
                                    <linearGradient id="gCurrent" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                                        <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.04)" vertical={false} />
                                <XAxis dataKey="range" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} />
                                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                                <RechartsTooltip content={<ChartTooltip />} />
                                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                                <Area type="monotone" dataKey="past" stroke="#94a3b8" strokeWidth={2} fillOpacity={1} fill="url(#gPast)" name="Before Swaraj-ID" />
                                <Area type="monotone" dataKey="current" stroke="#10b981" strokeWidth={2.5} fillOpacity={1} fill="url(#gCurrent)" name="Current Pipeline" />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Line Chart */}
                <div className="d-panel d-chart-panel">
                    <div className="d-panel-head">
                        <div className="d-panel-title-group">
                            <TrendingUp size={16} className="d-panel-icon" />
                            <h3 className="d-panel-title">Labour Code Violations</h3>
                        </div>
                        <span className="d-panel-badge">30-Day Trend</span>
                    </div>
                    <div className="d-chart-container">
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={VIOLATION_DATA} margin={{ top: 8, right: 24, left: -12, bottom: 0 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.04)" vertical={false} />
                                <XAxis dataKey="day" stroke="#94a3b8" fontSize={12} tickLine={false} axisLine={false} label={{ value: 'Day', position: 'insideBottom', offset: -2, fontSize: 11, fill: '#94a3b8' }} />
                                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                                <RechartsTooltip content={<ChartTooltip />} />
                                <Legend iconType="plainline" iconSize={16} wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                                <Line type="monotone" dataKey="detected" stroke="#ef4444" strokeWidth={2.5} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} name="Detected" />
                                <Line type="monotone" dataKey="resolved" stroke="#10b981" strokeWidth={2.5} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} name="Resolved" />
                            </LineChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </motion.div>

            {/* Leaderboard */}
            <motion.section
                className="d-panel d-leaderboard"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3, duration: 0.5 }}
            >
                <div className="d-panel-head">
                    <div className="d-panel-title-group">
                        <Table2 size={16} className="d-panel-icon" />
                        <h3 className="d-panel-title">Safety Score Leaderboard</h3>
                    </div>
                    <span className="d-panel-badge">{LEADERBOARD.length} Sites</span>
                </div>
                <div className="d-table-wrapper">
                    <table className="d-table">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>Site Name</th>
                                <th>Safety Score</th>
                                <th>Incidents</th>
                                <th>PPE Compliance</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {LEADERBOARD.map((lb, i) => {
                                const st = getStatusStyle(lb.status);
                                return (
                                    <tr key={i}>
                                        <td className="d-rank">{i + 1}</td>
                                        <td>
                                            <div className="d-site-name">
                                                <MapPin size={14} />
                                                {lb.site}
                                            </div>
                                        </td>
                                        <td>
                                            <div className="d-score-bar">
                                                <div className="d-score-fill" style={{ width: `${lb.score}%`, background: lb.score >= 80 ? '#10b981' : lb.score >= 70 ? '#f59e0b' : '#ef4444' }} />
                                                <span className="d-score-num">{lb.score}</span>
                                            </div>
                                        </td>
                                        <td>
                                            <span className={`d-incident-count ${lb.incidents > 3 ? 'danger' : ''}`}>
                                                {lb.incidents}
                                            </span>
                                        </td>
                                        <td>{lb.compliance}</td>
                                        <td>
                                            <span className="d-status-badge" style={{ background: st.bg, color: st.color, borderColor: st.border }}>
                                                {lb.status}
                                            </span>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </motion.section>

            {/* Map + Feed Grid */}
            <motion.div
                className="d-bottom-grid"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4, duration: 0.5 }}
            >
                {/* Map Panel */}
                <div className="d-panel d-map-panel">
                    <div className="d-panel-head">
                        <div className="d-panel-title-group">
                            <MapPin size={16} className="d-panel-icon" />
                            <h3 className="d-panel-title">Live Mumbai Sites</h3>
                        </div>
                        <div className="d-tab-group">
                            <button className={`d-tab ${activeTab === 'live' ? 'active' : ''}`} onClick={() => setActiveTab('live')}>
                                <Eye size={13} />
                                Live Status
                            </button>
                            <button className={`d-tab ${activeTab === 'grievance' ? 'active' : ''}`} onClick={() => setActiveTab('grievance')}>
                                <FileText size={13} />
                                Grievance
                            </button>
                            <button className="d-tab d-tab-sos" onClick={triggerHeatAlert}>
                                <AlertTriangle size={13} />
                                Demo SOS
                            </button>
                        </div>
                    </div>
                    <div className="d-map-container">
                        <Map
                            {...viewState}
                            onMove={evt => setViewState(evt.viewState)}
                            mapStyle="mapbox://styles/mapbox/dark-v11"
                            mapboxAccessToken={MAPBOX_TOKEN}
                            attributionControl={false}
                        >
                            {mapDots.map(dot => (
                                <Marker
                                    key={dot.id}
                                    longitude={dot.lng}
                                    latitude={dot.lat}
                                    anchor="center"
                                >
                                    <div
                                        className="d-map-dot"
                                        style={{
                                            backgroundColor: dot.safe ? '#10b981' : '#ef4444',
                                            '--dot-color': dot.safe ? '16, 185, 129' : '239, 68, 68'
                                        } as any}
                                        onMouseEnter={() => setHoveredDot(dot)}
                                        onMouseLeave={() => setHoveredDot(null)}
                                    />
                                </Marker>
                            ))}

                            {hoveredDot && (
                                <Popup
                                    longitude={hoveredDot.lng}
                                    latitude={hoveredDot.lat}
                                    anchor="bottom"
                                    onClose={() => setHoveredDot(null)}
                                    closeButton={false}
                                    className="d-popup"
                                    offset={12}
                                >
                                    <div className="d-popup-content">
                                        <strong className="d-popup-name">{hoveredDot.name}</strong>
                                        <div className="d-popup-row">
                                            <Users size={12} /> {hoveredDot.pop} active workers
                                        </div>
                                        <div className="d-popup-row">🌡️ {hoveredDot.temp}°C</div>
                                        {!hoveredDot.safe && (
                                            <div className="d-popup-alert">
                                                <AlertTriangle size={12} /> {hoveredDot.alert}
                                            </div>
                                        )}
                                    </div>
                                </Popup>
                            )}
                        </Map>
                    </div>
                </div>

                {/* Activity Feed */}
                <div className="d-panel d-feed-panel">
                    <div className="d-panel-head">
                        <div className="d-panel-title-group">
                            <Radio size={16} className="d-panel-icon" />
                            <h3 className="d-panel-title">Activity Feed</h3>
                        </div>
                        <div className="d-live-badge small">
                            <span className="d-pulse" />
                            LIVE
                        </div>
                    </div>
                    <div className="d-feed-list">
                        <AnimatePresence mode="popLayout">
                            {events.map((ev, i) => (
                                <motion.div
                                    key={`${ev}-${i}`}
                                    className={`d-feed-item ${ev.includes('ALERT') ? 'alert' : ''}`}
                                    initial={{ opacity: 0, x: -20, height: 0 }}
                                    animate={{ opacity: 1, x: 0, height: 'auto' }}
                                    exit={{ opacity: 0, x: 20, height: 0 }}
                                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                                    layout
                                >
                                    <div className="d-feed-dot" />
                                    <div className="d-feed-body">
                                        <span className="d-feed-time">
                                            <Clock size={10} />
                                            Just Now
                                        </span>
                                        <span className="d-feed-text">{ev}</span>
                                    </div>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </div>
                </div>
            </motion.div>
        </div>
    );
}
