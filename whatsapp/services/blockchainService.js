/**
 * Blockchain Service — SwarajID Smart Contract Integration
 *
 * Connects to the deployed SwarajID.sol on Ethereum (Sepolia testnet)
 * via ethers.js. A backend relayer wallet signs & pays gas so workers
 * never touch crypto or MetaMask.
 *
 * Every worker action (register, log job, dispute, skill cert) is
 * mirrored on-chain, building an immutable Swaraj Score history.
 */

const { ethers } = require('ethers');
const crypto = require('crypto');

// ── Contract Config ──────────────────────────────────────────────────

const CONTRACT_ADDRESS = '0xaf606abd76f9581c02762ba0cb2851215abd328c';

const CONTRACT_ABI = [
  "function registerWorker(address _workerAddr, string memory _segment) external",
  "function updateScore(address _workerAddr, uint256 _newScore) external",
  "function logJobCompletion(address _workerAddr) external",
  "function anchorWageProof(address _workerAddr, bytes32 _docHash, uint256 _amount, string memory _employerId) external",
  "function fileGrievance(address _workerAddr) external",
  "function issueSkillCert(address _workerAddr, string memory _skillName, bytes32 _certHash, string memory _issuer) external",
  "function addManager(address _manager) external",
  "function removeManager(address _manager) external",
  "function getWorkerProfile(address _workerAddr) external view returns (tuple(bool isRegistered, uint256 swarajScore, uint256 jobsCompleted, uint256 grievanceCount, uint256 lastUpdated, string segment))",
  "function getWageHistoryCount(address _workerAddr) external view returns (uint256)",
  "function getSkillCount(address _workerAddr) external view returns (uint256)",
  "function managers(address) external view returns (bool)",
  "function owner() external view returns (address)"
];

// ── Singleton Instances ──────────────────────────────────────────────

let provider = null;
let relayerWallet = null;
let contract = null;
let isInitialised = false;

/**
 * Initialise ethers provider, relayer wallet, and contract instance.
 * Safe to call multiple times — idempotent.
 */
function init() {
  if (isInitialised) return true;

  const rpcUrl = process.env.ETH_RPC_URL;
  const privateKey = process.env.RELAYER_PRIVATE_KEY;

  if (!rpcUrl || !privateKey) {
    console.warn('[Blockchain] ETH_RPC_URL or RELAYER_PRIVATE_KEY not set — blockchain features disabled.');
    return false;
  }

  try {
    provider = new ethers.JsonRpcProvider(rpcUrl);
    relayerWallet = new ethers.Wallet(privateKey, provider);
    contract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, relayerWallet);
    isInitialised = true;
    console.log(`[Blockchain] Connected. Relayer: ${relayerWallet.address}`);
    return true;
  } catch (err) {
    console.error('[Blockchain] Init failed:', err.message);
    return false;
  }
}

function isEnabled() {
  return isInitialised;
}

// ── Deterministic Wallet from Phone ──────────────────────────────────
// Each worker gets a unique Ethereum address derived from their phone
// number. This means the same phone always maps to the same address,
// so on-chain identity is consistent even if the worker loses their
// device. The private key is never exposed to the worker.

const phoneWallets = new Map(); // cache

/**
 * Derive a deterministic wallet address from a phone number.
 * Uses HMAC-SHA256(phone, secret) → 32-byte seed → ethers.Wallet.
 */
function getWalletForPhone(phone) {
  if (phoneWallets.has(phone)) return phoneWallets.get(phone);

  const secret = process.env.WALLET_DERIVATION_SECRET || 'swaraj-id-default-secret-change-me';
  const seed = crypto.createHmac('sha256', secret).update(phone).digest('hex');
  const wallet = new ethers.Wallet('0x' + seed);

  phoneWallets.set(phone, wallet);
  return wallet;
}

function getAddressForPhone(phone) {
  return getWalletForPhone(phone).address;
}

// ── Helper: hash arbitrary data ─────────────────────────────────────

function hashData(data) {
  return ethers.keccak256(ethers.toUtf8Bytes(JSON.stringify(data)));
}

// ── On-Chain Write Functions ─────────────────────────────────────────
// All writes are fire-and-forget (async, non-blocking) so the IVR/SMS
// flow is never delayed by blockchain confirmation times. Errors are
// logged but swallowed — the off-chain record is the source of truth
// and the chain is an immutable backup.

/**
 * Register worker on-chain.
 * @param {string} phone    - Worker phone (→ wallet address)
 * @param {string} segment  - Work type / category
 */
async function registerWorkerOnChain(phone, segment) {
  if (!init()) return null;
  const addr = getAddressForPhone(phone);

  try {
    // Check if already registered
    const profile = await contract.getWorkerProfile(addr);
    if (profile.isRegistered) {
      console.log(`[Blockchain] Worker ${addr} already registered on-chain.`);
      return { address: addr, txHash: null, alreadyRegistered: true };
    }

    const tx = await contract.registerWorker(addr, segment || 'general');
    console.log(`[Blockchain] registerWorker TX: ${tx.hash}`);
    // Don't await confirmation — fire and forget
    tx.wait().then(receipt => {
      console.log(`[Blockchain] registerWorker confirmed in block ${receipt.blockNumber}`);
    }).catch(err => {
      console.error('[Blockchain] registerWorker confirm error:', err.message);
    });

    return { address: addr, txHash: tx.hash, alreadyRegistered: false };
  } catch (err) {
    console.error('[Blockchain] registerWorker error:', err.message);
    return null;
  }
}

/**
 * Log a job completion and anchor wage proof on-chain.
 * @param {string} phone     - Worker phone
 * @param {number} hours     - Hours worked
 * @param {number} rate      - Hourly rate ₹
 * @param {string} employerId - Employer identifier (optional)
 */
async function logJobOnChain(phone, hours, rate, employerId = 'self') {
  if (!init()) return null;
  const addr = getAddressForPhone(phone);
  const amount = hours * rate;

  try {
    // 1. Log job completion
    const tx1 = await contract.logJobCompletion(addr);
    console.log(`[Blockchain] logJobCompletion TX: ${tx1.hash}`);

    // 2. Anchor wage proof hash
    const proofData = { phone, hours, rate, amount, date: new Date().toISOString(), employerId };
    const docHash = hashData(proofData);

    const tx2 = await contract.anchorWageProof(addr, docHash, amount, employerId);
    console.log(`[Blockchain] anchorWageProof TX: ${tx2.hash}`);

    // Fire-and-forget confirmations
    Promise.all([tx1.wait(), tx2.wait()]).then(([r1, r2]) => {
      console.log(`[Blockchain] Job+Wage confirmed in blocks ${r1.blockNumber}, ${r2.blockNumber}`);
    }).catch(err => {
      console.error('[Blockchain] Job+Wage confirm error:', err.message);
    });

    return { address: addr, jobTx: tx1.hash, wageTx: tx2.hash, docHash };
  } catch (err) {
    console.error('[Blockchain] logJobOnChain error:', err.message);
    return null;
  }
}

/**
 * File a grievance on-chain.
 * @param {string} phone - Worker phone
 */
async function fileGrievanceOnChain(phone) {
  if (!init()) return null;
  const addr = getAddressForPhone(phone);

  try {
    const tx = await contract.fileGrievance(addr);
    console.log(`[Blockchain] fileGrievance TX: ${tx.hash}`);

    tx.wait().then(receipt => {
      console.log(`[Blockchain] fileGrievance confirmed in block ${receipt.blockNumber}`);
    }).catch(err => {
      console.error('[Blockchain] fileGrievance confirm error:', err.message);
    });

    return { address: addr, txHash: tx.hash };
  } catch (err) {
    console.error('[Blockchain] fileGrievance error:', err.message);
    return null;
  }
}

/**
 * Update Swaraj Score on-chain.
 * @param {string} phone    - Worker phone
 * @param {number} newScore - New score (0-1000)
 */
async function updateScoreOnChain(phone, newScore) {
  if (!init()) return null;
  const addr = getAddressForPhone(phone);
  const score = Math.min(1000, Math.max(0, Math.round(newScore)));

  try {
    const tx = await contract.updateScore(addr, score);
    console.log(`[Blockchain] updateScore TX: ${tx.hash} → ${score}`);

    tx.wait().then(receipt => {
      console.log(`[Blockchain] updateScore confirmed in block ${receipt.blockNumber}`);
    }).catch(err => {
      console.error('[Blockchain] updateScore confirm error:', err.message);
    });

    return { address: addr, txHash: tx.hash, score };
  } catch (err) {
    console.error('[Blockchain] updateScore error:', err.message);
    return null;
  }
}

/**
 * Issue a skill certificate on-chain.
 * @param {string} phone     - Worker phone
 * @param {string} skillName - Skill name
 * @param {string} issuer    - Issuing authority
 */
async function issueSkillOnChain(phone, skillName, issuer = 'Swaraj-ID System') {
  if (!init()) return null;
  const addr = getAddressForPhone(phone);

  try {
    const certData = { phone, skillName, issuer, issuedAt: new Date().toISOString() };
    const certHash = hashData(certData);

    const tx = await contract.issueSkillCert(addr, skillName, certHash, issuer);
    console.log(`[Blockchain] issueSkillCert TX: ${tx.hash}`);

    tx.wait().then(receipt => {
      console.log(`[Blockchain] issueSkillCert confirmed in block ${receipt.blockNumber}`);
    }).catch(err => {
      console.error('[Blockchain] issueSkillCert confirm error:', err.message);
    });

    return { address: addr, txHash: tx.hash, certHash };
  } catch (err) {
    console.error('[Blockchain] issueSkillCert error:', err.message);
    return null;
  }
}

// ── On-Chain Read Functions ──────────────────────────────────────────

/**
 * Get worker's on-chain profile (Swaraj Score, jobs, grievances).
 * @param {string} phone - Worker phone
 * @returns {Object|null}
 */
async function getOnChainProfile(phone) {
  if (!init()) return null;
  const addr = getAddressForPhone(phone);

  try {
    const profile = await contract.getWorkerProfile(addr);
    if (!profile.isRegistered) return null;

    const wageCount = await contract.getWageHistoryCount(addr);
    const skillCount = await contract.getSkillCount(addr);

    return {
      address: addr,
      isRegistered: profile.isRegistered,
      swarajScore: Number(profile.swarajScore),
      jobsCompleted: Number(profile.jobsCompleted),
      grievanceCount: Number(profile.grievanceCount),
      lastUpdated: Number(profile.lastUpdated),
      segment: profile.segment,
      wageProofs: Number(wageCount),
      skillCerts: Number(skillCount)
    };
  } catch (err) {
    console.error('[Blockchain] getOnChainProfile error:', err.message);
    return null;
  }
}

// ── Score Calculation Logic ──────────────────────────────────────────
// Swaraj Score formula (0-1000):
//   Base:      500
//   +10        per job completed  (max +200)
//   +5         per wage proof anchored (max +100)
//   -20        per grievance filed (max -100)
//   +15        per skill cert (max +100)
//   +50        for >30 days logged in current month
//   Capped at  1000

function calculateSwarajScore(profile) {
  if (!profile) return 500;

  let score = 500;
  score += Math.min(200, profile.jobsCompleted * 10);
  score += Math.min(100, profile.wageProofs * 5);
  score -= Math.min(100, profile.grievanceCount * 20);
  score += Math.min(100, profile.skillCerts * 15);

  return Math.min(1000, Math.max(0, score));
}

// ── Exports ──────────────────────────────────────────────────────────

module.exports = {
  init,
  isEnabled,
  getAddressForPhone,
  hashData,
  registerWorkerOnChain,
  logJobOnChain,
  fileGrievanceOnChain,
  updateScoreOnChain,
  issueSkillOnChain,
  getOnChainProfile,
  calculateSwarajScore,
  CONTRACT_ADDRESS
};
