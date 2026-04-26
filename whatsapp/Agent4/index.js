/**
 * Agent 4: Haq & Shikayat (Rights Advocate) — Module Index
 *
 * Barrel export for the Agent4 module.
 */

const constants = require('./constants');
const groq = require('./rightsGroq');
const service = require('./rightsService');

module.exports = {
  // Constants
  ...constants,

  // Groq AI Extraction
  detectRightsIntent: groq.detectRightsIntent,
  extractComplaint: groq.extractComplaint,
  classifyRightsQuery: groq.classifyRightsQuery,
  quickDetectComplaintType: groq.quickDetectComplaintType,
  quickDetectRightsTopic: groq.quickDetectRightsTopic,

  // Core Service
  fileComplaint: service.fileComplaint,
  trackComplaint: service.trackComplaint,
  getRightsInfo: service.getRightsInfo,
  getRelevantHelplines: service.getRelevantHelplines,
  notifyUnion: service.notifyUnion,
  sendAcknowledgement: service.sendAcknowledgement,
  getDetailedTopicInfo: service.getDetailedTopicInfo,
  getWorkerComplaintStats: service.getWorkerComplaintStats
};
