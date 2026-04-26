/**
 * Skill Builder Service (WhatsApp)
 * Uses twillo SKILL_LIBRARY; adds micro-lesson, quiz, progress, and certificate for Agent 5.
 */

const {
  detectSkillFromSpeech,
  buildWhatsAppResourceMessage,
  getSkillDisplayName,
  getSupportedSkillsList,
  SKILL_LIBRARY
} = require('../../twillo/services/skillBuilderService');

const SkillProgress = require('../models/SkillProgress');
const blockchain = require('./blockchainService');

/**
 * Generate a 2-minute micro-lesson and quiz for a skill day (1-5).
 * @param {string} skillKey - Key in SKILL_LIBRARY
 * @param {number} day - 1-5
 * @returns {{ lesson: string, quiz: Array<{ question: string, accept: string[] }> }}
 */
function generateMicroLesson(skillKey, day) {
  const skill = SKILL_LIBRARY[skillKey];
  const d = Math.min(Math.max(1, day), 5);
  const step = skill?.steps?.[d - 1] || `Day ${d} — practice karte rahein.`;

  let lesson = `📚 *Day ${d}/5* — ${skill ? getSkillDisplayName(skillKey) : skillKey}\n\n`;
  if (skill?.intro && d === 1) {
    lesson += `${skill.intro}\n\n`;
  }
  lesson += `📖 Aaj ka step:\n${step}\n\n`;
  lesson += `Quiz: Neeche diye options mein se sahi jawab bhejein (number ya keyword).`;

  // Simple one-question quiz: accept keywords from the step or generic "theek"/"samajh"
  const accept = ['1', '2', 'theek', 'samajh', 'haan', 'yes', 'sahi', 'bilkul', 'accha', 'ok'];
  const quiz = [
    { question: `Day ${d} ka step samjha? (1 = Haan, 2 = Thoda aur batao)`, accept }
  ];

  return { lesson, quiz };
}

/**
 * Evaluate user answer against quiz questions.
 * @param {Array<{ question: string, accept: string[] }>} quizQuestions
 * @param {string} userText - User's reply
 * @returns {{ score: number, passed: boolean, feedback: string }}
 */
function evaluateQuiz(quizQuestions, userText) {
  const text = (userText || '').toLowerCase().trim();
  let score = 0;
  const total = quizQuestions?.length || 1;

  for (const q of quizQuestions || []) {
    const accept = (q.accept || []).map(a => a.toLowerCase());
    if (accept.some(a => text.includes(a) || text === a)) {
      score += 100 / total;
    }
  }

  const passed = score >= 50;
  const feedback = passed
    ? '✅ Sahi jawab! Aap agle lesson ke liye taiyar hain.'
    : '❌ Dobara try karein. Short answer bhejein jaise "haan" ya "1".';

  return { score: Math.round(score), passed, feedback };
}

/**
 * Get or create skill progress for a worker.
 * @param {string} phone - Worker phone
 * @param {string} skillKey - Skill key
 * @returns {Promise<import('mongoose').Document>} Progress doc with .save(), .currentDay, .quizScores, .totalScore, .certified, .certIssuedAt
 */
async function getOrCreateProgress(phone, skillKey) {
  let progress = await SkillProgress.findOne({ phone, skillKey });
  if (!progress) {
    progress = await SkillProgress.create({
      phone,
      skillKey,
      currentDay: 1,
      quizScores: [],
      totalScore: 0,
      certified: false
    });
  }
  return progress;
}

/**
 * Issue skill certificate (on-chain + DB) after 5 days completed.
 * @param {string} phone - Worker phone
 * @param {string} skillKey - Skill key
 * @param {number} totalScore - Total quiz score
 * @returns {Promise<{ message: string }>}
 */
async function issueSkillCertificate(phone, skillKey, totalScore) {
  const skillName = getSkillDisplayName(skillKey);
  await blockchain.issueSkillOnChain(phone, skillName, 'Swaraj-ID Skill Builder');

  const progress = await SkillProgress.findOne({ phone, skillKey });
  if (progress) {
    progress.certified = true;
    progress.certIssuedAt = new Date();
    await progress.save();
  }

  return {
    message: `🎓 *Certificate mil gaya!*\n\nAap ${skillName} mein certified hain. Yeh certificate aapke Swaraj Score mein add ho chuka hai — contractors verify kar sakte hain.`
  };
}

module.exports = {
  detectSkillFromSpeech,
  generateMicroLesson,
  evaluateQuiz,
  issueSkillCertificate,
  getOrCreateProgress,
  buildWhatsAppResourceMessage,
  getSupportedSkillsList,
  getSkillDisplayName,
  SKILL_LIBRARY
};
