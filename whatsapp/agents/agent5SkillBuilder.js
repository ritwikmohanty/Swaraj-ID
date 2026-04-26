/**
 * Agent 5: Skill Builder & Score Master (WhatsApp only)
 * Handles: Swaraj Score, QR/Pehchaan, 2-min micro-lessons + quiz, skill certificates,
 * ZK proof sharing, social recovery. All logic lives here; message.js delegates to this module.
 */

const { getMessageState, setStep, setData } = require('../services/messageState');
const { findWorkerByPhone, getSwarajProfile } = require('../services/workerService');
const blockchain = require('../services/blockchainService');
const {
  detectSkillFromSpeech,
  generateMicroLesson,
  evaluateQuiz,
  issueSkillCertificate,
  getOrCreateProgress,
  buildWhatsAppResourceMessage,
  getSupportedSkillsList,
  getSkillDisplayName,
  SKILL_LIBRARY
} = require('../services/skillBuilderService');
const {
  generateZKProof,
  verifyZKProof,
  registerRecoveryPeers,
  initiateSocialRecovery,
  processRecoveryResponse,
  getRecoveryStatus
} = require('../services/scoreService');
const { buildMenuMessage } = require('../utils/menuMessages');
const { logCall } = require('../utils/logger');

let sendWhatsAppOutbound = () => {};

function setDeps(deps) {
  if (deps.sendWhatsAppOutbound) sendWhatsAppOutbound = deps.sendWhatsAppOutbound;
}

// =====================================================================
// Menu
// =====================================================================

function buildSkillBuilderMenu(worker) {
  const name = worker ? worker.name : 'Worker';
  return `🎓 *Skill & Score (Skill Builder & Score Master)*\n\n` +
    `${name}, kya karna hai?\n\n` +
    `5.1 — 📊 Swaraj Score dekhein\n` +
    `5.2 — 🪪 QR Code (Pehchaan Card)\n` +
    `5.3 — ✅ Verification Code se verify karein\n` +
    `5.4 — 📚 Skill Sikhein (2-Min Micro-Lesson + Quiz)\n` +
    `5.5 — 🔐 Proof Bhejein (ZK Proof for Contractor)\n` +
    `5.6 — 🔒 ID Recovery (Phone Kho Gaya?)\n\n` +
    `Number bhejein ya voice note mein bolein!\n` +
    `"Mera score batao" | "Skill sikhao" | "Proof bhejo"\n` +
    `Menu ke liye "0" bhejein.`;
}

// =====================================================================
// Sub-menu router
// =====================================================================

async function handleSkillBuilderSubMenu(phone, text, worker, msgSid) {
  const t = text.toLowerCase().trim();

  if (t === '1' || t === '5.1' || t === '51' || /\b(score|swaraj)\b/.test(t)) {
    if (!worker) { return 'Aapka registration nahi mila. Pehle "2.1" bhejein.'; }
    return handleSwarajScore(phone, msgSid);
  }
  if (t === '2' || t === '5.2' || t === '52' || /\b(qr|card|pehchaan)\b/.test(t)) {
    if (!worker) { return 'Aapka registration nahi mila. Pehle "2.1" bhejein.'; }
    return handleQRCode(phone, msgSid);
  }
  if (t === '3' || t === '5.3' || t === '53' || /\b(verify|code)\b/.test(t)) {
    return 'Verification code bhejein (8 character) aur worker ki jaankari dekhein.';
  }
  if (t === '4' || t === '5.4' || t === '54' || /\b(sikhao|seekh|learn|lesson|course|training)\b/.test(t)) {
    return handleSkillLearn(phone, text, worker, msgSid);
  }
  if (t === '5' || t === '5.5' || t === '55' || /\b(proof|bhejo|share|saajha)\b/.test(t)) {
    if (!worker) { return 'Aapka registration nahi mila. Pehle "2.1" bhejein.'; }
    return handleProofShare(phone, text, worker, msgSid);
  }
  if (t === '6' || t === '5.6' || t === '56' || /\b(recover|kho gaya|lost|restore)\b/.test(t)) {
    return handleRecovery(phone, text, worker, msgSid);
  }
  if (t === '0' || /\b(menu|back|wapas)\b/.test(t)) {
    setStep(phone, 'menu');
    return buildMenuMessage(worker);
  }

  return buildSkillBuilderMenu(worker);
}

// =====================================================================
// Swaraj Score
// =====================================================================

async function handleSwarajScore(phone, msgSid) {
  const worker = await findWorkerByPhone(phone);
  if (!worker) {
    return 'Aapka registration nahi mila. "1" bhejein registration ke liye.';
  }

  const walletAddr = blockchain.getAddressForPhone(phone);
  const shortAddr = `${walletAddr.slice(0, 6)}...${walletAddr.slice(-4)}`;

  let msg = `⛓️ Swaraj Identity Profile\n\n`;
  msg += `👷 ${worker.name} (${worker.workerId})\n`;
  msg += `🔗 Wallet: ${shortAddr}\n`;

  try {
    const profile = await getSwarajProfile(phone);
    if (profile && profile.isRegistered) {
      msg += `\n📊 Swaraj Score: ${profile.swarajScore}/1000\n`;
      msg += `🏆 Jobs completed: ${profile.jobsCompleted}\n`;
      msg += `📜 Wage proofs: ${profile.wageProofs}\n`;
      msg += `🚨 Grievances: ${profile.grievanceCount}\n`;
      msg += `🎓 Skill certs: ${profile.skillCerts}\n`;

      if (profile.swarajScore >= 700) {
        msg += `\n🌟 Excellent! Aap ek trusted worker hain.`;
      } else if (profile.swarajScore >= 500) {
        msg += `\n✅ Good standing. Kaam darj karte rahein score badhane ke liye.`;
      } else {
        msg += `\n📈 Score improve karne ke liye regularly kaam darj karein.`;
      }
    } else {
      msg += `\n⏳ On-chain profile abhi confirm ho raha hai...`;
      msg += `\nThodi der baad dobara check karein.`;
    }
  } catch (err) {
    msg += `\n⚠️ Blockchain data abhi load nahi ho paya. Baad mein try karein.`;
  }

  logCall(msgSid, 'swaraj_score_checked', { phone, wallet: shortAddr });

  msg += `\n\nQR Code ke liye "7" bhejein.\nMenu ke liye "0" bhejein.`;
  return msg;
}

// =====================================================================
// QR Code — Pehchaan Card
// =====================================================================

async function handleQRCode(phone, msgSid) {
  const worker = await findWorkerByPhone(phone);
  if (!worker) {
    return 'Aapka registration nahi mila. "1" bhejein registration ke liye.';
  }

  const walletAddr = blockchain.getAddressForPhone(phone);
  const shortAddr = `${walletAddr.slice(0, 6)}...${walletAddr.slice(-4)}`;
  const baseUrl = process.env.NGROK_URL || `http://localhost:${process.env.PORT || 3001}`;
  const qrUrl = `${baseUrl}/qr/${walletAddr}`;
  const verifyUrl = `${baseUrl}/verify/${walletAddr}`;

  logCall(msgSid, 'qr_code_requested', { phone, wallet: shortAddr });

  const text = `🪪 Swaraj Pehchaan Card\n\n` +
    `👷 ${worker.name}\n` +
    `🔗 Wallet: ${shortAddr}\n\n` +
    `👆 Yeh QR code scan karke koi bhi aapka Swaraj Score verify kar sakta hai.\n\n` +
    `🔗 Verify link: ${verifyUrl}\n\n` +
    `Menu ke liye "0" bhejein.`;

  return { text, mediaUrl: qrUrl };
}

// =====================================================================
// Skill Learn — list & start micro-lesson
// =====================================================================

async function handleSkillLearn(phone, text, worker, msgSid) {
  logCall(msgSid, 'agent5_skill_learn', { phone });

  const detectedSkill = detectSkillFromSpeech(text);
  if (detectedSkill) {
    return handleSkillSelect(phone, text, worker, msgSid);
  }

  setStep(phone, 'skill_select');
  const skillsList = getSupportedSkillsList();

  return `📚 *Skill Sikhein — 2-Minute Micro-Lessons*\n\n` +
    `Kaun si skill seekhni hai? Number bhejein:\n\n` +
    `${skillsList}\n\n` +
    `Ya seedha skill ka naam bolein/likhein (jaise "driving" ya "silai").\n\n` +
    `Har skill mein 5 daily lessons + quiz hain.\n` +
    `Quiz pass karein → Skill Certificate milega! 🎓\n\n` +
    `Menu ke liye "0" bhejein.`;
}

async function handleSkillSelect(phone, text, worker, msgSid) {
  const t = text.toLowerCase().trim();

  if (t === '0' || /\b(menu|back|wapas)\b/.test(t)) {
    setStep(phone, 'menu');
    return buildMenuMessage(worker);
  }
  if (t === '5' || /\b(skill.?menu)\b/.test(t)) {
    setStep(phone, 'skill_builder_menu');
    return buildSkillBuilderMenu(worker);
  }

  const skillKey = detectSkillFromSpeech(text);
  if (!skillKey) {
    setStep(phone, 'skill_select');
    const skillsList = getSupportedSkillsList();
    return `❓ Skill samajh nahi aaya. Kripya number ya naam bhejein:\n\n${skillsList}\n\n` +
      `Jaise: "1" ya "driving" ya "silai"`;
  }

  const progress = await getOrCreateProgress(phone, skillKey);
  const skillName = getSkillDisplayName(skillKey);

  if (progress.certified) {
    return `✅ *Aap ${skillName} mein already certified hain!* 🎓\n\n` +
      `Certificate Date: ${progress.certIssuedAt ? progress.certIssuedAt.toLocaleDateString() : 'N/A'}\n\n` +
      `Koi aur skill seekhna hai? "5.4" bhejein.\n` +
      `Resources dekhne ke liye "R" bhejein.\n` +
      `Menu ke liye "0" bhejein.`;
  }

  const { lesson, quiz } = generateMicroLesson(skillKey, progress.currentDay);

  setStep(phone, 'skill_quiz');
  setData(phone, {
    currentSkill: skillKey,
    currentDay: progress.currentDay,
    quizQuestions: quiz
  });

  logCall(msgSid, 'skill_lesson_delivered', {
    phone, skill: skillKey, day: progress.currentDay
  });

  return lesson;
}

async function handleSkillLesson(phone, text, worker, msgSid) {
  const state = getMessageState(phone);
  const skillKey = state?.data?.currentSkill;
  const t = text.toLowerCase().trim();

  if (t === '0' || /\b(menu|back|wapas)\b/.test(t)) {
    setStep(phone, 'menu');
    return buildMenuMessage(worker);
  }

  if (!skillKey || !SKILL_LIBRARY[skillKey]) {
    setStep(phone, 'skill_builder_menu');
    return buildSkillBuilderMenu(worker);
  }

  if (t === 'r' || /\b(resource|video|youtube|link)\b/.test(t)) {
    const name = worker ? worker.name : null;
    return buildWhatsAppResourceMessage(skillKey, name) + '\n\nAgle lesson ke liye "NEXT" bhejein.';
  }

  const progress = await getOrCreateProgress(phone, skillKey);
  const { lesson, quiz } = generateMicroLesson(skillKey, progress.currentDay);

  setStep(phone, 'skill_quiz');
  setData(phone, {
    currentSkill: skillKey,
    currentDay: progress.currentDay,
    quizQuestions: quiz
  });

  return lesson;
}

async function handleSkillQuiz(phone, text, worker, msgSid) {
  const state = getMessageState(phone);
  const skillKey = state?.data?.currentSkill;
  const quizQuestions = state?.data?.quizQuestions;
  const currentDay = state?.data?.currentDay || 1;

  if (!skillKey || !quizQuestions) {
    setStep(phone, 'skill_builder_menu');
    return buildSkillBuilderMenu(worker);
  }

  const t = text.toLowerCase().trim();

  if (t === '0' || /\b(menu|back|wapas)\b/.test(t)) {
    setStep(phone, 'menu');
    return buildMenuMessage(worker);
  }
  if (t === '5' || t === 'skip') {
    setStep(phone, 'skill_builder_menu');
    return buildSkillBuilderMenu(worker);
  }

  const result = evaluateQuiz(quizQuestions, text);

  logCall(msgSid, 'skill_quiz_evaluated', {
    phone, skill: skillKey, day: currentDay,
    score: result.score, passed: result.passed
  });

  const progress = await getOrCreateProgress(phone, skillKey);
  progress.quizScores.push({
    day: currentDay,
    score: result.score,
    passed: result.passed,
    timestamp: new Date()
  });
  progress.totalScore += result.score;

  let response = result.feedback;

  if (result.passed) {
    progress.currentDay = Math.min(currentDay + 1, 5);
    await progress.save();

    if (currentDay >= 5) {
      const certResult = await issueSkillCertificate(phone, skillKey, progress.totalScore);

      response += `\n\n━━━━━━━━━━━━━━━━━━━━\n`;
      response += `🎉 *Saare 5 lessons complete!*\n\n`;
      response += certResult.message;
      response += `\n\nKoi aur skill seekhna hai? "5.4" bhejein.`;

      setStep(phone, 'skill_builder_menu');
    } else {
      response += `\n\n━━━━━━━━━━━━━━━━━━━━\n`;
      response += `📖 Day ${currentDay} complete! ✅\n`;
      response += `📅 Next: Day ${currentDay + 1}/5\n\n`;
      response += `Agle lesson ke liye "NEXT" bhejein.\n`;
      response += `Resources dekhne ke liye "R" bhejein.\n`;
      response += `Menu ke liye "0" bhejein.`;

      setStep(phone, 'skill_lesson');
      setData(phone, { currentSkill: skillKey, currentDay: currentDay + 1 });
    }
  } else {
    await progress.save();
    response += `\n\nDobara try karne ke liye "5.4" bhejein aur "${getSkillDisplayName(skillKey)}" select karein.`;
    setStep(phone, 'skill_builder_menu');
  }

  if (t === 'r' || /\b(resource|video|youtube|link)\b/.test(t)) {
    const name = worker ? worker.name : null;
    return buildWhatsAppResourceMessage(skillKey, name);
  }

  return response;
}

// =====================================================================
// Proof Share — ZK proof for contractor
// =====================================================================

async function handleProofShare(phone, text, worker, msgSid) {
  if (!worker) {
    return 'Aapka registration nahi mila. Pehle "2.1" bhejein registration ke liye.';
  }

  logCall(msgSid, 'agent5_proof_share', { phone });

  const result = await generateZKProof(phone, worker);

  setStep(phone, 'skill_builder_menu');
  return result.message;
}

async function handleProofShareCode(phone, text, worker, msgSid) {
  const t = text.toUpperCase().trim();

  if (/^[A-Z0-9]{8}$/.test(t)) {
    const result = verifyZKProof(t);
    setStep(phone, 'menu');
    return result.message;
  }

  setStep(phone, 'menu');
  return 'Verification code galat format hai. 8-character code bhejein.';
}

// =====================================================================
// Recovery — Social recovery
// =====================================================================

async function handleRecovery(phone, text, worker, msgSid) {
  logCall(msgSid, 'agent5_recovery', { phone });

  const t = text.toLowerCase().trim();

  const recoverMatch = t.match(/^recover\s+(yes|no|haan|nahi)\s+(\+?\d{10,15})$/);
  if (recoverMatch) {
    const approved = recoverMatch[1] === 'yes' || recoverMatch[1] === 'haan';
    const workerPhone = recoverMatch[2];
    const result = await processRecoveryResponse(phone, workerPhone, approved);
    return result.message;
  }

  const initiateMatch = t.match(/^recover\s+(\+?\d{10,15})$/);
  if (initiateMatch) {
    const workerPhone = initiateMatch[1];
    const result = await initiateSocialRecovery(workerPhone, phone, sendWhatsAppOutbound);
    setStep(phone, 'menu');
    return result;
  }

  if (worker) {
    const status = await getRecoveryStatus(phone);

    if (status.includes('Recovery Peers Registered') || status.includes('Recovery In Progress') || status.includes('Recovery Complete')) {
      return status + `\n\nNaye peers register karne ke liye 3 numbers bhejein:\n` +
        `Jaise: "9876543210, 9876543211, 9876543212"\n\n` +
        `Menu ke liye "0" bhejein.`;
    }

    setStep(phone, 'recovery_peers');
    return `🔒 *Social Recovery Setup*\n\n` +
      `${worker.name}, agar phone kho jaaye ya number change ho toh recovery ke liye 3 trusted contacts chahiye.\n\n` +
      `3 log jinpe aap bharosa karte hain — unke phone numbers bhejein:\n` +
      `Jaise: "9876543210, 9876543211, 9876543212"\n\n` +
      `Yeh log aapki ID recover karne mein madad karengey.\n` +
      `2/3 approve karein → poora ID + score restore!\n\n` +
      `Menu ke liye "0" bhejein.`;
  }

  setStep(phone, 'recovery_initiate');
  return `🔒 *ID Recovery*\n\n` +
    `Aapka registration nahi mila. Kya aap purana ID recover karna chahte hain?\n\n` +
    `Apna purana phone number bhejein:\n` +
    `Jaise: "RECOVER 9876543210"\n\n` +
    `Aapke trusted contacts ko confirmation request bheja jayega.\n\n` +
    `Naya registration ke liye "2.1" bhejein.\n` +
    `Menu ke liye "0" bhejein.`;
}

async function handleRecoveryPeers(phone, text, worker, msgSid) {
  const t = text.toLowerCase().trim();

  if (t === '0' || /\b(menu|back|wapas)\b/.test(t)) {
    setStep(phone, 'menu');
    return buildMenuMessage(worker);
  }

  const phoneRegex = /\+?\d{10,15}/g;
  const phones = text.match(phoneRegex);

  if (!phones || phones.length === 0) {
    return `❌ Phone numbers nahi mila. Kripya 10-digit numbers bhejein:\n` +
      `Jaise: "9876543210, 9876543211, 9876543212"\n\n` +
      `Menu ke liye "0" bhejein.`;
  }

  const peerPhones = phones.filter(p => !p.includes(phone.replace(/\D/g, '').slice(-10))).slice(0, 3);

  if (peerPhones.length === 0) {
    return `❌ Apna khud ka number nahi daal sakte. Doosre logon ke numbers bhejein.`;
  }

  const result = await registerRecoveryPeers(phone, peerPhones);

  setStep(phone, 'skill_builder_menu');
  return result;
}

async function handleRecoveryInitiate(phone, text, worker, msgSid) {
  const t = text.toLowerCase().trim();

  if (t === '0' || /\b(menu|back|wapas)\b/.test(t)) {
    setStep(phone, 'menu');
    return buildMenuMessage(worker);
  }

  const match = t.match(/(?:recover\s+)?(\+?\d{10,15})/);
  if (match) {
    const workerPhone = match[1];
    const result = await initiateSocialRecovery(workerPhone, phone, sendWhatsAppOutbound);
    setStep(phone, 'menu');
    return result;
  }

  return `Purana phone number bhejein jise recover karna hai:\n` +
    `Jaise: "RECOVER 9876543210"\n\n` +
    `Menu ke liye "0" bhejein.`;
}

module.exports = {
  setDeps,
  buildSkillBuilderMenu,
  handleSkillBuilderSubMenu,
  handleSwarajScore,
  handleQRCode,
  handleSkillLearn,
  handleSkillSelect,
  handleSkillLesson,
  handleSkillQuiz,
  handleProofShare,
  handleProofShareCode,
  handleRecovery,
  handleRecoveryPeers,
  handleRecoveryInitiate
};
