/**
 * Conversation State Management
 * Tracks call state, context, and transcripts.
 * Uses in-memory Map with optional MongoDB persistence.
 */

const activeCalls = new Map();
const CALL_TTL_MS = 60 * 60 * 1000; // 60 minutes

let SessionModel = null;
try {
  SessionModel = require('../models/Session');
} catch (e) { }

async function persistCallToDB(callSid, state) {
  if (!SessionModel) return;

  const updateDoc = {
    sessionId: callSid,
    type: 'voice',
    step: state.workerFlow || state.selectedModule || 'menu',
    data: {
      context: state.context,
      callerNumber: state.callerNumber,
      selectedModule: state.selectedModule,
      workerFlow: state.workerFlow,
      caseData: state.caseData
    },
    lastActivity: new Date(),
    ttl: CALL_TTL_MS
  };

  try {
    await SessionModel.findOneAndUpdate(
      { sessionId: callSid },
      updateDoc,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (err) {
    if (err.code === 11000) {
      // Retry without upsert if a duplicate key race condition occurred
      SessionModel.findOneAndUpdate({ sessionId: callSid }, updateDoc)
        .catch(e => console.error('[conversationState] persist retry error:', e.message));
    } else {
      console.error('[conversationState] persist error:', err.message);
    }
  }
}

function getCallState(callSid) {
  if (!callSid) return null;
  return activeCalls.get(callSid) || null;
}

function initCallState(callSid, initialState = {}) {
  const defaultState = {
    language: 'hi-IN',
    context: {},
    currentIntent: null,
    selectedModule: null,
    caseData: {},
    caseId: null,
    transcript: [],
    startTime: new Date(),
    pendingAction: null,
    questionAsked: false,
    workerFlow: null,
    workerId: null,
    workerName: null,
    workerCity: null,
    workerHours: null
  };

  const state = { ...defaultState, ...initialState };
  activeCalls.set(callSid, state);
  persistCallToDB(callSid, state);
  return state;
}

function updateCallState(callSid, updates) {
  const currentState = getCallState(callSid);
  if (!currentState) {
    return initCallState(callSid, updates);
  }

  const updatedState = {
    ...currentState,
    ...updates,
    context: {
      ...currentState.context,
      ...(updates.context || {})
    }
  };

  activeCalls.set(callSid, updatedState);
  persistCallToDB(callSid, updatedState);
  return updatedState;
}

function addToTranscript(callSid, role, text) {
  const state = getCallState(callSid);
  if (!state) {
    initCallState(callSid);
  }

  const updatedState = updateCallState(callSid, {
    transcript: [
      ...(getCallState(callSid)?.transcript || []),
      { role, text, timestamp: new Date().toISOString() }
    ]
  });

  return updatedState;
}

function setPendingAction(callSid, action) {
  return updateCallState(callSid, { pendingAction: action });
}

function clearPendingAction(callSid) {
  return updateCallState(callSid, { pendingAction: null });
}

function updateContext(callSid, contextUpdates) {
  const state = getCallState(callSid);
  if (!state) {
    initCallState(callSid);
  }

  return updateCallState(callSid, {
    context: {
      ...(state?.context || {}),
      ...contextUpdates
    }
  });
}

function setQuestionAsked(callSid, asked = true) {
  return updateCallState(callSid, { questionAsked: asked });
}

function setSelectedModule(callSid, module) {
  return updateCallState(callSid, { selectedModule: module });
}

function updateCaseData(callSid, data) {
  const state = getCallState(callSid);
  if (!state) {
    initCallState(callSid);
  }
  return updateCallState(callSid, {
    caseData: {
      ...(state?.caseData || {}),
      ...data
    }
  });
}

function setCaseId(callSid, caseId) {
  return updateCallState(callSid, { caseId });
}

function clearCallState(callSid) {
  if (callSid) {
    activeCalls.delete(callSid);
    if (SessionModel) {
      SessionModel.deleteOne({ sessionId: callSid, type: 'voice' }).catch(() => { });
    }
  }
}

function getAllActiveCalls() {
  return Array.from(activeCalls.entries()).map(([callSid, state]) => ({
    callSid,
    ...state,
    duration: Math.floor((new Date() - state.startTime) / 1000)
  }));
}

function cleanupOldCalls(maxAgeMinutes = 60) {
  const now = new Date();
  const maxAge = maxAgeMinutes * 60 * 1000;

  for (const [callSid, state] of activeCalls.entries()) {
    const age = now - state.startTime;
    if (age > maxAge) {
      activeCalls.delete(callSid);
    }
  }
}

const _cleanupInterval = setInterval(() => {
  cleanupOldCalls();
}, 10 * 60 * 1000);

function stopCleanupTimer() {
  clearInterval(_cleanupInterval);
}

module.exports = {
  getCallState,
  initCallState,
  updateCallState,
  addToTranscript,
  setPendingAction,
  clearPendingAction,
  updateContext,
  setQuestionAsked,
  setSelectedModule,
  updateCaseData,
  setCaseId,
  clearCallState,
  getAllActiveCalls,
  cleanupOldCalls,
  stopCleanupTimer
};
