/**
 * Agent 1: Kaam Dhundo (Job Finder) — Module Index
 *
 * Barrel export for the Agent1 module.
 */

const constants = require('./constants');
const groq = require('./jobFinderGroq');
const service = require('./jobFinderService');

module.exports = {
  // Constants
  ...constants,

  // Groq AI Extraction
  detectJobRole: groq.detectJobRole,
  extractJobSearch: groq.extractJobSearch,
  extractContractorDemand: groq.extractContractorDemand,
  quickExtractJobSearch: groq.quickExtractJobSearch,
  quickExtractDemand: groq.quickExtractDemand,

  // Core Service
  searchJobs: service.searchJobs,
  applyToJob: service.applyToJob,
  getRecommendations: service.getRecommendations,
  createDemand: service.createDemand,
  notifyMatchedWorkers: service.notifyMatchedWorkers,
  getContractorJobs: service.getContractorJobs
};
