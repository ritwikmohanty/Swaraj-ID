/**
 * Message State Management
 * Tracks per-phone-number conversation state for SMS/WhatsApp messaging.
 * Unlike call state (keyed by CallSid), this persists across messages
 * from the same phone number and expires after inactivity.
 */

const messageStates = new Map();

const STATE_TTL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Get or create message state for a phone number.
 */
function getMessageState(phone) {
  if (!phone) return null;
  const state = messageStates.get(phone);
  if (state) {
    state.lastActivity = Date.now();
    return state;
  }
  return null;
}

/**
 * Initialize message state for a phone number.
 */
function initMessageState(phone) {
  const state = {
    phone,
    step: 'menu',           // current conversation step
    data: {},               // accumulated data (name, city, workType, hours, rate, days...)
    history: [],            // recent messages [{role, text, ts}]
    lastActivity: Date.now(),
    createdAt: Date.now()
  };
  messageStates.set(phone, state);
  return state;
}

/**
 * Update message state fields.
 */
function updateMessageState(phone, updates) {
  let state = messageStates.get(phone);
  if (!state) {
    state = initMessageState(phone);
  }
  Object.assign(state, updates);
  state.lastActivity = Date.now();
  messageStates.set(phone, state);
  return state;
}

/**
 * Set the current step.
 */
function setStep(phone, step) {
  return updateMessageState(phone, { step });
}

/**
 * Update accumulated data.
 */
function setData(phone, dataUpdates) {
  const state = messageStates.get(phone) || initMessageState(phone);
  state.data = { ...state.data, ...dataUpdates };
  state.lastActivity = Date.now();
  return state;
}

/**
 * Add a message to history.
 */
function addMessage(phone, role, text) {
  const state = messageStates.get(phone) || initMessageState(phone);
  state.history.push({ role, text, ts: new Date().toISOString() });
  // Keep last 20 messages
  if (state.history.length > 20) {
    state.history = state.history.slice(-20);
  }
  state.lastActivity = Date.now();
  return state;
}

/**
 * Clear message state (reset conversation).
 */
function clearMessageState(phone) {
  messageStates.delete(phone);
}

/**
 * Cleanup stale sessions.
 */
function cleanupStaleSessions() {
  const now = Date.now();
  for (const [phone, state] of messageStates.entries()) {
    if (now - state.lastActivity > STATE_TTL_MS) {
      messageStates.delete(phone);
    }
  }
}

// Cleanup every 5 minutes
const _cleanupTimer = setInterval(cleanupStaleSessions, 5 * 60 * 1000);

function stopCleanupTimer() {
  clearInterval(_cleanupTimer);
}

module.exports = {
  getMessageState,
  initMessageState,
  updateMessageState,
  setStep,
  setData,
  addMessage,
  clearMessageState,
  cleanupStaleSessions,
  stopCleanupTimer
};
