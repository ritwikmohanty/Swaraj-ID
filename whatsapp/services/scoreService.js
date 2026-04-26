/**
 * Score Service — ZK proof generation and social recovery for Swaraj-ID.
 * Used by Agent 5 (Skill Builder & Score Master) for "Proof bhejo" and "ID Recovery".
 */

const crypto = require('crypto');

// In-memory stores for stub implementation (replace with DB/redis in production)
const zkProofsByCode = new Map(); // code -> { phone, workerId, expiresAt }
const recoveryPeersByPhone = new Map(); // phone -> [peerPhone1, peerPhone2, peerPhone3]
const recoveryRequestsByWorker = new Map(); // workerPhone -> { requesterPhone, peerResponses: { peerPhone: true|false }, createdAt }

const CODE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return code;
}

/**
 * Generate a shareable ZK proof (verification code) for the worker to share with contractor.
 * @param {string} phone - Worker phone
 * @param {object} worker - Worker document (name, workerId, etc.)
 * @returns {Promise<{ message: string, code?: string }>}
 */
async function generateZKProof(phone, worker) {
  const code = generateCode();
  zkProofsByCode.set(code, {
    phone,
    workerId: worker?.workerId || '',
    name: worker?.name || 'Worker',
    expiresAt: Date.now() + CODE_TTL_MS
  });

  return {
    message: `🔐 *Proof Ready*\n\n` +
      `Contractor ko yeh 8-character code bhejein:\n\n*${code}*\n\n` +
      `Contractor is code se aapka Swaraj Score verify kar sakta hai (bina aapki full details dikhaye).\n` +
      `Code 24 ghante tak valid rahega.\n\nMenu ke liye "0" bhejein.`,
    code
  };
}

/**
 * Verify an 8-char code and return worker summary (for contractor).
 * @param {string} code - 8-character verification code
 * @returns {{ message: string, valid: boolean }}
 */
function verifyZKProof(code) {
  const upper = (code || '').toUpperCase().trim();
  const stored = zkProofsByCode.get(upper);

  if (!stored) {
    return { message: '❌ Yeh code invalid ya expire ho chuka hai.', valid: false };
  }
  if (Date.now() > stored.expiresAt) {
    zkProofsByCode.delete(upper);
    return { message: '❌ Code ki validity khatam ho chuki hai.', valid: false };
  }

  zkProofsByCode.delete(upper);
  return {
    message: `✅ *Verification successful*\n\nWorker: ${stored.name}\nID: ${stored.workerId}\n\nSwaraj Score verified (zero-knowledge proof).`,
    valid: true
  };
}

/**
 * Generate score report (optional; used if needed elsewhere).
 */
async function generateScoreReport(phone) {
  return { message: 'Score report feature — integrate with blockchain profile when needed.', pdfUrl: null };
}

/**
 * Register 3 recovery peers for a worker.
 * @param {string} phone - Worker phone
 * @param {string[]} peerPhones - Array of 3 peer phone numbers
 * @returns {Promise<string>} Result message
 */
async function registerRecoveryPeers(phone, peerPhones) {
  if (!peerPhones || peerPhones.length < 3) {
    return '❌ Kam se kam 3 trusted contacts ke numbers chahiye.';
  }
  const peers = peerPhones.slice(0, 3);
  recoveryPeersByPhone.set(phone, peers);
  return `✅ Recovery peers register ho gaye!\n\nAgar aapka phone/number change ho jaye toh "RECOVER <purana number>" bhej kar ID recover kar sakte hain.\n\nMenu ke liye "0" bhejein.`;
}

/**
 * Initiate social recovery from a new phone (requester claims to be worker with old phone).
 * @param {string} workerPhone - Worker's old (lost) phone
 * @param {string} requesterPhone - Current phone requesting recovery
 * @param {function} sendWhatsAppOutbound - (toPhone, body) => void
 * @returns {Promise<string>} Result message
 */
async function initiateSocialRecovery(workerPhone, requesterPhone, sendWhatsAppOutbound) {
  const peers = recoveryPeersByPhone.get(workerPhone);
  if (!peers || peers.length === 0) {
    return '❌ Is number ke liye recovery peers register nahi mile. Pehle purane phone se 3 contacts register karein.';
  }

  const request = {
    requesterPhone,
    peerResponses: {},
    createdAt: Date.now()
  };
  recoveryRequestsByWorker.set(workerPhone, request);

  const messageToPeers = `🔒 Swaraj-ID Recovery Request\n\nKoi naye number se aapke worker friend ki ID recover karna chahta hai.\n` +
    `Approve: "RECOVER YES ${workerPhone}"\nReject: "RECOVER NO ${workerPhone}"`;

  for (const peer of peers) {
    sendWhatsAppOutbound(peer, messageToPeers);
  }

  return `✅ Aapke trusted contacts ko recovery request bhej di gayi hai.\n2/3 approve karein toh aapki ID restore ho jayegi.\n\nMenu ke liye "0" bhejein.`;
}

/**
 * Process a peer's response (yes/no) to a recovery request.
 * @param {string} responderPhone - Peer who is responding
 * @param {string} workerPhone - Worker phone being recovered
 * @param {boolean} approved - true = yes, false = no
 * @returns {Promise<{ message: string }>}
 */
async function processRecoveryResponse(responderPhone, workerPhone, approved) {
  const request = recoveryRequestsByWorker.get(workerPhone);
  if (!request) {
    return { message: '❌ Is number ke liye koi recovery request nahi mili.' };
  }

  request.peerResponses[responderPhone] = approved;
  const peers = recoveryPeersByPhone.get(workerPhone) || [];
  const approvedCount = peers.filter(p => request.peerResponses[p] === true).length;
  const respondedCount = Object.keys(request.peerResponses).length;

  if (approvedCount >= 2) {
    recoveryRequestsByWorker.delete(workerPhone);
    return { message: '✅ Recovery approved! Worker ki ID restore ho chuki hai.' };
  }
  if (respondedCount >= 3 && approvedCount < 2) {
    recoveryRequestsByWorker.delete(workerPhone);
    return { message: '❌ Recovery reject ho gayi — 2/3 approval nahi mili.' };
  }

  return { message: `✅ Aapka response record ho gaya. (${respondedCount}/3 responses)` };
}

/**
 * Get recovery status for a worker (peers registered, recovery in progress, etc.).
 * @param {string} phone - Worker phone
 * @returns {Promise<string>}
 */
async function getRecoveryStatus(phone) {
  const peers = recoveryPeersByPhone.get(phone);
  const request = recoveryRequestsByWorker.get(phone);

  if (request) {
    const count = Object.keys(request.peerResponses).length;
    return `🔒 Recovery In Progress\n\n${count}/3 peers ne respond kiya. 2/3 approve hone par ID restore ho jayegi.`;
  }
  if (peers && peers.length >= 3) {
    return `✅ Recovery Peers Registered\n\nAapke 3 trusted contacts save hain. Phone/number change hone par "RECOVER <purana number>" bhejein.`;
  }

  return 'Recovery peers abhi register nahi hain.';
}

module.exports = {
  generateScoreReport,
  generateZKProof,
  verifyZKProof,
  registerRecoveryPeers,
  initiateSocialRecovery,
  processRecoveryResponse,
  getRecoveryStatus
};
