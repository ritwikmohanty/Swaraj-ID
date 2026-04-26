/**
 * Message State Management
 * Tracks per-phone-number conversation state for SMS/WhatsApp messaging.
 * Uses in-memory Map with optional MongoDB persistence for restart survival.
 */

const messageStates = new Map();
const STATE_TTL_MS = 30 * 60 * 1000; // 30 minutes

let SessionModel = null;
try {
  SessionModel = require('../models/Session');
} catch (e) {
  // Models may not be loaded yet
}

async function persistToDB(phone, state) {
  if (!SessionModel) return;

  const updateDoc = {
    sessionId: phone,
    type: 'message',
    step: state.step,
    data: state.data,
    lastActivity: new Date(),
    ttl: STATE_TTL_MS
  };

  try {
    await SessionModel.findOneAndUpdate(
      { sessionId: phone },
      updateDoc,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (err) {
    if (err.code === 11000) {
      SessionModel.findOneAndUpdate({ sessionId: phone }, updateDoc)
        .catch(e => console.error('[messageState] persist retry error:', e.message));
    } else {
      console.error('[messageState] persist error:', err.message);
    }
  }
}

async function loadFromDB(phone) {
  if (!SessionModel) return null;
  try {
    const doc = await SessionModel.findOne({
      sessionId: phone,
      type: 'message',
      lastActivity: { $gt: new Date(Date.now() - STATE_TTL_MS) }
    });
    if (doc) {
      return {
        phone,
        step: doc.step || 'IDLE',
        data: doc.data || {},
        history: [],
        lastActivity: doc.lastActivity.getTime(),
        createdAt: doc.createdAt.getTime()
      };
    }
  } catch (e) { }
  return null;
}

function getMessageState(phone) {
  if (!phone) return null;
  let state = messageStates.get(phone);
  if (state) {
    state.lastActivity = Date.now();
    return state;
  }
  return null;
}

function initMessageState(phone) {
  const state = {
    phone,
    step: 'IDLE',
    data: {},
    history: [],
    lastActivity: Date.now(),
    createdAt: Date.now()
  };
  messageStates.set(phone, state);
  persistToDB(phone, state);
  return state;
}

function updateMessageState(phone, updates) {
  let state = messageStates.get(phone);
  if (!state) {
    state = initMessageState(phone);
  }
  Object.assign(state, updates);
  state.lastActivity = Date.now();
  messageStates.set(phone, state);
  persistToDB(phone, state);
  return state;
}

function setStep(phone, step) {
  return updateMessageState(phone, { step });
}

function setData(phone, dataUpdates) {
  const state = messageStates.get(phone) || initMessageState(phone);
  state.data = { ...state.data, ...dataUpdates };
  state.lastActivity = Date.now();
  messageStates.set(phone, state);
  persistToDB(phone, state);
  return state;
}

function addMessage(phone, role, text) {
  const state = messageStates.get(phone) || initMessageState(phone);
  state.history.push({ role, text, ts: new Date().toISOString() });
  if (state.history.length > 20) {
    state.history = state.history.slice(-20);
  }
  state.lastActivity = Date.now();
  return state;
}

function clearMessageState(phone) {
  messageStates.delete(phone);
  if (SessionModel) {
    SessionModel.deleteOne({ sessionId: phone, type: 'message' }).catch(() => { });
  }
}

function cleanupStaleSessions() {
  const now = Date.now();
  for (const [phone, state] of messageStates.entries()) {
    if (now - state.lastActivity > STATE_TTL_MS) {
      messageStates.delete(phone);
    }
  }
}

const _cleanupTimer = setInterval(cleanupStaleSessions, 5 * 60 * 1000);

function stopCleanupTimer() {
  clearInterval(_cleanupTimer);
}

async function loadSessionsFromDB() {
  if (!SessionModel) return;
  try {
    const docs = await SessionModel.find({
      type: 'message',
      lastActivity: { $gt: new Date(Date.now() - STATE_TTL_MS) }
    });
    for (const doc of docs) {
      const phone = doc.sessionId;
      if (!messageStates.has(phone)) {
        messageStates.set(phone, {
          phone,
          step: doc.step || 'IDLE',
          data: doc.data || {},
          history: [],
          lastActivity: doc.lastActivity.getTime(),
          createdAt: doc.createdAt.getTime()
        });
      }
    }
  } catch (e) {
    console.error('[messageState] loadFromDB error:', e.message);
  }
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
  stopCleanupTimer,
  loadSessionsFromDB
};
