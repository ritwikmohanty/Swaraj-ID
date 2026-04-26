/**
 * Twilio Voice Webhook Routes
 * Civic Access IVR — handles incoming calls, module selection, and speech processing
 */

const express = require('express');
const twilio = require('twilio');
const VoiceResponse = twilio.twiml.VoiceResponse;
const { recognizeIntent, extractEntities, detectLanguage, mapDigitToModule, detectModuleFromSpeech } = require('../services/intentRecognition');
const { generateResponse, getFollowUpQuestion, getMainMenu, getModuleWelcome } = require('../services/responseGenerator');
const { getAIResponse, isEnabled: isGroqEnabled } = require('../services/groqService');
const { buildCase, formatCaseSMS } = require('../services/caseGenerator');
const {
  initCallState,
  updateCallState,
  addToTranscript,
  getCallState,
  setPendingAction,
  clearPendingAction,
  updateContext,
  setQuestionAsked,
  setSelectedModule,
  updateCaseData,
  setCaseId
} = require('../services/conversationState');
const { logCall, logTranscript, logError, logIntentRecognition, logResponse } = require('../utils/logger');
const { sanitizeForTwiML, getFallbackPhrase } = require('../utils/twimlHelpers');
const {
  detectSkillFromSpeech,
  buildSkillTeachingScript,
  buildWhatsAppResourceMessage,
  getSkillDisplayName,
  getSupportedSkillsList
} = require('../services/skillBuilderService');
const { sendWhatsAppMessage } = require('../services/whatsappService');
const { sendSkillResources, sendRightsInfo, notifyGrievanceFiled } = require('../services/eventBridge');
const {
  detectRightsOrGrievance,
  detectRightsTopic,
  detectGrievanceCategory,
  getRightsResponse,
  getAIRightsAnswer,
  fileGrievance,
  buildGrievanceAcknowledgement,
  buildRightsWhatsAppMessage,
  getRightsGrievanceMenu,
  getSupportedGrievanceCategories,
  getSupportedRightsTopics,
  getGrievanceCategoryLabel
} = require('../services/labourRightsGrievanceService');

const router = express.Router();

// Middleware to parse Twilio webhook data
router.use(express.urlencoded({ extended: true }));

/**
 * POST /voice - Initial call handler
 * Greets caller and presents 5-option IVR menu
 */
router.post('/', (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;

  // Initialize call state
  initCallState(callSid, {
    callerNumber: from
  });

  logCall(callSid, 'call_started', { from });

  const response = new VoiceResponse();

  // Greeting
  response.say({
    voice: 'Polly.Aditi',
    language: 'hi-IN'
  }, 'Namaste! Nagrik Suvidha Helpline mein aapka swagat hai.');

  // IVR Menu with DTMF + speech
  const menuText = getMainMenu('hi-IN');

  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 8,
    numDigits: 1,
    language: 'hi-IN',
    speechTimeout: 'auto',
    action: '/voice/module-select',
    method: 'POST'
  });

  gather.say({
    voice: 'Polly.Aditi',
    language: 'hi-IN'
  }, menuText);

  addToTranscript(callSid, 'bot', menuText);

  // If no input, repeat menu
  response.say({
    voice: 'Polly.Aditi',
    language: 'hi-IN'
  }, 'Kripya ek se chheh tak koi number dabayein.');

  response.redirect('/voice');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/module-select - Process IVR module selection (DTMF or speech)
 */
router.post('/module-select', (req, res) => {
  const callSid = req.body.CallSid;
  const digits = req.body.Digits || '';
  const speechResult = req.body.SpeechResult || '';

  logTranscript(callSid, 'user', digits || speechResult);

  // Determine module from DTMF digit or speech
  let module = null;

  if (digits) {
    module = mapDigitToModule(digits);
  }

  if (!module && speechResult) {
    // Try to detect language first
    const language = detectLanguage(speechResult);
    updateCallState(callSid, { language });

    // Try to detect module from speech
    module = detectModuleFromSpeech(speechResult);
  }

  const state = getCallState(callSid);
  const language = state?.language || 'hi-IN';

  const response = new VoiceResponse();

  if (!module) {
    // Could not determine module, ask again
    response.say({
      voice: 'Polly.Aditi',
      language: language
    }, language === 'hi-IN'
      ? 'Kshama karein, main samajh nahi paya. Kripya ek se chheh tak koi number dabayein.'
      : 'Sorry, I did not understand. Please press a number from 1 to 6.');

    response.redirect('/voice');

    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // If worker module selected, redirect to worker IVR
  if (module === 'worker') {
    response.redirect('/worker');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // If skill builder module selected, redirect to skill builder IVR
  if (module === 'skill_builder') {
    response.redirect('/voice/skill-builder');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // If labour rights module selected, redirect to labour rights IVR
  if (module === 'labour_rights') {
    response.redirect('/voice/labour-rights');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // Set the selected module
  setSelectedModule(callSid, module);

  logCall(callSid, 'module_selected', { module, digits, speechResult });

  // Module welcome message
  const welcomeText = getModuleWelcome(module, language);

  response.say({
    voice: 'Polly.Aditi',
    language: language
  }, welcomeText);

  addToTranscript(callSid, 'bot', welcomeText);

  // Gather speech input for module-specific conversation
  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 8,
    language: language,
    speechTimeout: 'auto',
    action: '/voice/process-speech',
    method: 'POST'
  });

  // If no input, prompt again
  response.say({
    voice: 'Polly.Aditi',
    language: language
  }, language === 'hi-IN'
    ? 'Kripya apni samasya bataiye.'
    : 'Please describe your issue.');

  response.redirect('/voice/process-speech');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/process-speech - Process user speech within selected module
 */
router.post('/process-speech', async (req, res) => {
  const callSid = req.body.CallSid;
  const speechResult = req.body.SpeechResult || '';
  const digits = req.body.Digits || '';

  // If user presses 0, go back to main menu
  if (digits === '0') {
    setSelectedModule(callSid, null);
    const response = new VoiceResponse();
    response.redirect('/voice');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  if (!speechResult && !digits) {
    const state = getCallState(callSid);
    const language = state?.language || 'hi-IN';

    const response = new VoiceResponse();
    response.say({
      voice: 'Polly.Aditi',
      language: language
    }, language === 'hi-IN'
      ? 'Kshama karein, main aapki awaaz nahi sun paya. Kripya dobara boliye.'
      : 'Sorry, I could not hear you. Please say again.');

    const gather = response.gather({
      input: 'dtmf speech',
      timeout: 8,
      language: language,
      speechTimeout: 'auto',
      action: '/voice/process-speech',
      method: 'POST'
    });

    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  const userInput = speechResult || digits;
  logTranscript(callSid, 'user', userInput);

  const state = getCallState(callSid);
  const language = state?.language || 'hi-IN';
  const activeModule = state?.selectedModule || null;

  // If skill_builder is the active module, route to skill detection
  if (activeModule === 'skill_builder') {
    const response = new VoiceResponse();
    response.redirect('/voice/skill-builder');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // If labour_rights is the active module, route to labour rights
  if (activeModule === 'labour_rights') {
    const response = new VoiceResponse();
    response.redirect('/voice/labour-rights');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // Recognize intent with module context
  const intentResult = recognizeIntent(userInput, activeModule);
  const entities = extractEntities(userInput);

  logIntentRecognition(callSid, userInput, intentResult, entities);

  // Update context and case data
  updateContext(callSid, {
    previousIntent: state?.currentIntent,
    lastEntities: entities
  });

  updateCallState(callSid, {
    currentIntent: intentResult.intent
  });

  // Collect case data from entities
  if (entities.ward) updateCaseData(callSid, { ward: entities.ward });
  if (entities.area) updateCaseData(callSid, { area: entities.area });
  if (entities.category) updateCaseData(callSid, { category: entities.category });

  let responseText = null;

  // Use Groq AI if enabled and not a simple yes/no
  if (isGroqEnabled() && intentResult.intent !== 'yes_response' && intentResult.intent !== 'no_response') {
    try {
      const aiText = await getAIResponse(userInput, language, state?.transcript || [], intentResult.intent, activeModule);
      if (aiText && aiText.length >= 10) {
        responseText = aiText;
        logResponse(callSid, 'groq_ai', responseText, language);
      }
    } catch (err) {
      logError(callSid, 'Groq AI failed, using keyword fallback', err);
    }
  }

  // Fallback: keyword-based response
  if (!responseText) {
    const context = {
      previousIntent: state?.currentIntent,
      questionAsked: state?.questionAsked || false,
      pendingAction: state?.pendingAction
    };
    responseText = generateResponse(intentResult.intent, entities, language, context);
    logResponse(callSid, intentResult.intent, responseText, language);
  }

  responseText = responseText || getFallbackPhrase(language);

  addToTranscript(callSid, 'bot', responseText);

  const response = new VoiceResponse();

  // Speak main response
  const textToSpeak = sanitizeForTwiML(responseText, language);
  response.say({
    voice: 'Polly.Aditi',
    language: language,
    interruptible: true
  }, textToSpeak);

  // Ask SMS follow-up
  const followUp = getFollowUpQuestion(language, activeModule);
  const safeFollowUp = sanitizeForTwiML(followUp, language);
  response.say({
    voice: 'Polly.Aditi',
    language: language
  }, safeFollowUp);

  addToTranscript(callSid, 'bot', followUp);

  setPendingAction(callSid, 'sms');

  // Gather follow-up response
  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 5,
    language: language,
    speechTimeout: 'auto',
    action: '/voice/handle-followup',
    method: 'POST'
  });

  // If no response, continue
  response.say({
    voice: 'Polly.Aditi',
    language: language
  }, language === 'hi-IN'
    ? 'Kya main aur kisi mudde mein madad kar sakta hoon?'
    : 'Can I help with any other issue?');

  response.redirect('/voice/process-speech');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/handle-followup - Handle follow-up (SMS, case creation, continue, end)
 */
router.post('/handle-followup', (req, res) => {
  const callSid = req.body.CallSid;
  const speechResult = req.body.SpeechResult || '';
  const digits = req.body.Digits || '';

  const userInput = speechResult || digits;
  logTranscript(callSid, 'user', userInput);

  const state = getCallState(callSid);
  const language = state?.language || 'hi-IN';
  const activeModule = state?.selectedModule;

  // Recognize yes/no
  const intentResult = recognizeIntent(userInput);

  const response = new VoiceResponse();

  if (intentResult.intent === 'yes_response') {
    if (state?.pendingAction === 'sms') {
      logCall(callSid, 'sms_requested', {});

      // Build case and generate SMS summary
      const caseObj = buildCase({
        module: activeModule,
        callSid,
        callerNumber: state.callerNumber,
        language,
        caseData: state.caseData || {},
        transcript: state.transcript || []
      });

      setCaseId(callSid, caseObj.caseId);

      // TODO: Send actual SMS via Twilio
      const smsSummary = formatCaseSMS(caseObj, language);
      logCall(callSid, 'case_created', { caseId: caseObj.caseId, smsSummary });

      response.say({
        voice: 'Polly.Aditi',
        language: language
      }, language === 'hi-IN'
        ? `Theek hai, aapki Case ID hai ${caseObj.caseId}. Main aapko SMS bhej raha hoon. Kya main aur kisi mudde mein madad kar sakta hoon?`
        : `Okay, your Case ID is ${caseObj.caseId}. I am sending you an SMS. Can I help with any other issue?`);

      clearPendingAction(callSid);
      addToTranscript(callSid, 'bot', `Case ID: ${caseObj.caseId}`);

    } else if (state?.pendingAction === 'transfer') {
      logCall(callSid, 'transfer_requested', {});
      response.say({
        voice: 'Polly.Aditi',
        language: language
      }, language === 'hi-IN'
        ? 'Ek minute, main aapko concerned department se jod raha hoon.'
        : 'One minute, I am connecting you to the concerned department.');

      clearPendingAction(callSid);
    } else {
      response.say({
        voice: 'Polly.Aditi',
        language: language
      }, language === 'hi-IN'
        ? 'Theek hai. Kya main aur kisi mudde mein madad kar sakta hoon?'
        : 'Okay. Can I help with any other issue?');
    }
  } else if (intentResult.intent === 'no_response') {
    clearPendingAction(callSid);
    response.say({
      voice: 'Polly.Aditi',
      language: language
    }, language === 'hi-IN'
      ? 'Theek hai. Kya main aur kisi mudde mein madad kar sakta hoon? Ya zero dabayein main menu ke liye.'
      : 'Okay. Can I help with any other issue? Or press zero for main menu.');
  } else {
    response.say({
      voice: 'Polly.Aditi',
      language: language
    }, language === 'hi-IN'
      ? 'Kya main aur kisi mudde mein madad kar sakta hoon?'
      : 'Can I help with any other issue?');
  }

  // Continue conversation
  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 8,
    language: language,
    speechTimeout: 'auto',
    action: '/voice/process-speech',
    method: 'POST'
  });

  // If no response, end call gracefully
  response.say({
    voice: 'Polly.Aditi',
    language: language
  }, language === 'hi-IN'
    ? 'Dhanyawad! Nagrik Suvidha Helpline aapki seva mein hamesha tayar hai. Namaste!'
    : 'Thank you! Civic Access Helpline is always ready to serve you. Goodbye!');

  response.hangup();

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/skill-builder - Entry point for Skill Builder IVR
 * Asks the caller which skill they want to learn
 */
router.post('/skill-builder', (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';

  setSelectedModule(callSid, 'skill_builder');
  logCall(callSid, 'skill_builder_entry', { from });

  const response = new VoiceResponse();

  const welcomeText = language === 'hi-IN'
    ? 'Skill Builder mein aapka swagat hai! Main aapko koi bhi naya hunar seekhne mein madad karunga aur WhatsApp par sare resources bhi bhejunga.'
    : 'Welcome to Skill Builder! I will teach you a new skill and send all resources to your WhatsApp.';

  response.say({ voice: 'Polly.Aditi', language }, welcomeText);

  const gather = response.gather({
    input: 'speech',
    timeout: 8,
    language,
    speechTimeout: 'auto',
    action: '/voice/skill-detect',
    method: 'POST'
  });

  const promptText = language === 'hi-IN'
    ? `Aap kaunsi skill seekhna chahte hain? Bol sakte hain: ${getSupportedSkillsList('hi-IN')}`
    : `Which skill would you like to learn? You can say: ${getSupportedSkillsList('en-IN')}`;

  gather.say({ voice: 'Polly.Aditi', language }, promptText);
  addToTranscript(callSid, 'bot', welcomeText + ' ' + promptText);

  response.say({ voice: 'Polly.Aditi', language }, language === 'hi-IN'
    ? 'Kripya skill ka naam boliye.'
    : 'Please say the name of the skill.');
  response.redirect('/voice/skill-detect');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/skill-detect - Detect which skill the caller wants
 */
router.post('/skill-detect', (req, res) => {
  const callSid = req.body.CallSid;
  const speechResult = req.body.SpeechResult || '';

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';

  logTranscript(callSid, 'user', speechResult);

  const skillKey = detectSkillFromSpeech(speechResult);

  const response = new VoiceResponse();

  if (!skillKey) {
    // Could not detect skill — ask again
    const retryText = language === 'hi-IN'
      ? `Maafi kijiye, main samajh nahi paya. Kripya wapas boliye. Aap in mein se koi skill bol sakte hain: ${getSupportedSkillsList('hi-IN')}`
      : `Sorry, I could not understand. Please say again. You can choose from: ${getSupportedSkillsList('en-IN')}`;

    response.say({ voice: 'Polly.Aditi', language }, retryText);

    const gather = response.gather({
      input: 'speech',
      timeout: 8,
      language,
      speechTimeout: 'auto',
      action: '/voice/skill-detect',
      method: 'POST'
    });

    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // Save detected skill to call state
  updateCallState(callSid, { skillKey });
  logCall(callSid, 'skill_detected', { skill: skillKey, speech: speechResult });

  const skillName = getSkillDisplayName(skillKey, language);
  const confirmText = language === 'hi-IN'
    ? `Bahut accha! Aap ${skillName} seekhna chahte hain. Abhi main aapko 2 minute mein poori jaankari dunga aur WhatsApp par sare links bhi bhejunga. Suniye dhyan se!`
    : `Great! You want to learn ${skillName}. I will now guide you for 2 minutes and also send all the links to your WhatsApp. Listen carefully!`;

  response.say({ voice: 'Polly.Aditi', language }, confirmText);
  addToTranscript(callSid, 'bot', confirmText);

  response.redirect('/voice/skill-teach');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/skill-teach - Deliver 2-minute teaching session
 */
router.post('/skill-teach', async (req, res) => {
  const callSid = req.body.CallSid;

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';
  const skillKey = state.skillKey;

  const response = new VoiceResponse();

  if (!skillKey) {
    response.redirect('/voice/skill-builder');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  try {
    const segments = await buildSkillTeachingScript(skillKey, language);

    for (const segment of segments) {
      const safeText = sanitizeForTwiML(segment, language);
      if (safeText) {
        response.say({ voice: 'Polly.Aditi', language }, safeText);
        // Small pause between segments for natural speech rhythm
        response.pause({ length: 1 });
      }
    }
    addToTranscript(callSid, 'bot', `[Skill Teaching: ${skillKey}]`);
  } catch (err) {
    logError(callSid, 'Skill teach script generation failed', err);
    const fallback = language === 'hi-IN'
      ? 'Is skill ke baare mein main abhi guide nahi kar pa raha. WhatsApp par links zaroor bhejunga.'
      : 'I could not prepare the full lesson right now, but I will send the links to your WhatsApp.';
    response.say({ voice: 'Polly.Aditi', language }, fallback);
  }

  // Closing before sending WhatsApp links
  const closingText = language === 'hi-IN'
    ? 'Abhi main aapke WhatsApp par yeh sare YouTube videos aur resources bhej raha hoon. Apna phone check karein. Mehnat karo, kamyabi zaroor milegi!'
    : 'I am now sending all the YouTube videos and resources to your WhatsApp. Please check your phone. Work hard and success will surely follow!';

  response.say({ voice: 'Polly.Aditi', language }, closingText);
  addToTranscript(callSid, 'bot', closingText);

  response.redirect('/voice/skill-send-whatsapp');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/skill-send-whatsapp - Send WhatsApp resource links and end call
 */
router.post('/skill-send-whatsapp', async (req, res) => {
  const callSid = req.body.CallSid;

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';
  const skillKey = state.skillKey;
  const callerNumber = state.callerNumber;

  // Send WhatsApp message with all resources via BOTH paths
  if (callerNumber && skillKey) {
    try {
      const whatsappMessage = buildWhatsAppResourceMessage(skillKey, null);

      // Path 1: Direct Twilio send (uses twillo server's own Twilio credentials)
      const directResult = await sendWhatsAppMessage(callerNumber, whatsappMessage);

      // Path 2: Event Bridge → WhatsApp server (uses WA server's Twilio credentials)
      // This is the cross-server bridge call — sends via the WhatsApp server
      if (!directResult) {
        // Direct send failed/mocked → fall back to event bridge
        await sendSkillResources(callerNumber, skillKey, whatsappMessage);
      }

      logCall(callSid, 'skill_whatsapp_sent', { skill: skillKey, to: callerNumber, direct: !!directResult });
    } catch (err) {
      logError(callSid, 'Failed to send skill WhatsApp resources', err);
      // Last resort: try event bridge even if direct threw
      try {
        const whatsappMessage = buildWhatsAppResourceMessage(skillKey, null);
        await sendSkillResources(callerNumber, skillKey, whatsappMessage);
      } catch (bridgeErr) {
        logError(callSid, 'Event bridge fallback also failed', bridgeErr);
      }
    }
  }

  const response = new VoiceResponse();

  const thankYouText = language === 'hi-IN'
    ? 'Links aapke WhatsApp par pahunch gaye hain. Dhanyawad Nagrik Suvidha Helpline call karne ke liye. Aage badhte raho, kamyabi aapka intezaar kar rahi hai. Namaste!'
    : 'The links have been sent to your WhatsApp. Thank you for calling Civic Access Helpline. Keep moving forward, success is waiting for you. Goodbye!';

  response.say({ voice: 'Polly.Aditi', language }, thankYouText);
  addToTranscript(callSid, 'bot', thankYouText);

  // Offer to go back or end
  const continueText = language === 'hi-IN'
    ? 'Kya aap koi aur skill seekhna chahte hain ya kisi aur mudde mein madad chahiye? Zero dabayein main menu ke liye ya koi aur skill boliye.'
    : 'Would you like to learn another skill or need help with something else? Press zero for main menu or say another skill.';

  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 6,
    numDigits: 1,
    language,
    speechTimeout: 'auto',
    action: '/voice/skill-continue',
    method: 'POST'
  });

  gather.say({ voice: 'Polly.Aditi', language }, continueText);

  response.hangup();

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/skill-continue - Handle post-skill call continuation
 */
router.post('/skill-continue', (req, res) => {
  const callSid = req.body.CallSid;
  const digits = req.body.Digits || '';
  const speechResult = req.body.SpeechResult || '';

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';

  const response = new VoiceResponse();

  // Press 0 → main menu
  if (digits === '0') {
    updateCallState(callSid, { skillKey: null });
    setSelectedModule(callSid, null);
    response.redirect('/voice');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // Try another skill from speech
  const newSkill = detectSkillFromSpeech(speechResult || digits);
  if (newSkill) {
    updateCallState(callSid, { skillKey: newSkill });
    response.redirect('/voice/skill-teach');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // No recognizable input — end gracefully
  response.say({ voice: 'Polly.Aditi', language }, language === 'hi-IN'
    ? 'Dhanyawad! Nagrik Suvidha Helpline aapki seva mein hamesha tayar hai. Namaste!'
    : 'Thank you! Civic Access Helpline is always ready to serve you. Goodbye!');
  response.hangup();

  res.type('text/xml');
  res.send(response.toString());
});

// ══════════════════════════════════════════════════════════════════════
// ═══ LABOUR RIGHTS & GRIEVANCE IVR ROUTES ════════════════════════════
// ══════════════════════════════════════════════════════════════════════

/**
 * POST /voice/labour-rights - Entry point for Labour Rights & Grievance IVR
 */
router.post('/labour-rights', (req, res) => {
  const callSid = req.body.CallSid;
  const from = req.body.From;

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';

  setSelectedModule(callSid, 'labour_rights');
  logCall(callSid, 'labour_rights_entry', { from });

  const response = new VoiceResponse();

  const welcomeText = language === 'hi-IN'
    ? 'Mazdoor Adhikar aur Shikayat Suvidha mein aapka swagat hai! Main aapko aapke kanuni adhikar bataunga. Aur agar koi shikayat hai to usse Labour Union tak pahunchaunga aur aapko WhatsApp par acknowledgement bhi bhejunga.'
    : 'Welcome to Labour Rights and Grievance System! I will guide you about your legal rights. If you have any grievance, I will forward it to the Labour Union and send you an acknowledgement on WhatsApp.';

  response.say({ voice: 'Polly.Aditi', language }, welcomeText);
  addToTranscript(callSid, 'bot', welcomeText);

  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 8,
    numDigits: 1,
    language,
    speechTimeout: 'auto',
    action: '/voice/labour-rights-select',
    method: 'POST'
  });

  const menuText = getRightsGrievanceMenu(language);
  gather.say({ voice: 'Polly.Aditi', language }, menuText);
  addToTranscript(callSid, 'bot', menuText);

  response.say({ voice: 'Polly.Aditi', language }, language === 'hi-IN'
    ? 'Kripya apna sawaal boliye ya number dabayein.'
    : 'Please ask your question or press a number.');
  response.redirect('/voice/labour-rights');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/labour-rights-select - Route to rights info or grievance filing
 */
router.post('/labour-rights-select', async (req, res) => {
  const callSid = req.body.CallSid;
  const digits = req.body.Digits || '';
  const speechResult = req.body.SpeechResult || '';

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';
  const userInput = speechResult || digits;

  logTranscript(callSid, 'user', userInput);

  const response = new VoiceResponse();

  // Digit 1 = Rights info, Digit 2 = File grievance
  let subCategory = null;
  if (digits === '1') subCategory = 'rights';
  else if (digits === '2') subCategory = 'grievance';
  else subCategory = detectRightsOrGrievance(userInput) || 'rights';

  updateCallState(callSid, { rightsSubCategory: subCategory });

  if (subCategory === 'grievance') {
    // Go to grievance filing flow
    response.redirect('/voice/grievance-start');
  } else {
    // Ask about specific rights topic
    const gather = response.gather({
      input: 'speech',
      timeout: 8,
      language,
      speechTimeout: 'auto',
      action: '/voice/labour-rights-answer',
      method: 'POST'
    });

    const promptText = language === 'hi-IN'
      ? `Aap kaunse adhikar ke baare mein jaanna chahte hain? Bol sakte hain: ${getSupportedRightsTopics('hi-IN')}`
      : `Which right would you like to know about? You can say: ${getSupportedRightsTopics('en-IN')}`;

    gather.say({ voice: 'Polly.Aditi', language }, promptText);
    addToTranscript(callSid, 'bot', promptText);
  }

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/labour-rights-answer - Answer specific rights question
 */
router.post('/labour-rights-answer', async (req, res) => {
  const callSid = req.body.CallSid;
  const speechResult = req.body.SpeechResult || '';

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';

  logTranscript(callSid, 'user', speechResult);

  const topic = detectRightsTopic(speechResult);
  let responseText = null;

  // Try Gemini AI first for a conversational answer
  try {
    const aiAnswer = await getAIRightsAnswer(speechResult, language);
    if (aiAnswer) responseText = aiAnswer;
  } catch (err) {
    logError(callSid, 'Gemini rights AI failed', err);
  }

  // Fallback to knowledge base
  if (!responseText) {
    responseText = getRightsResponse(topic, language);
  }

  logCall(callSid, 'rights_answered', { topic, speech: speechResult });

  const response = new VoiceResponse();

  const safeText = sanitizeForTwiML(responseText, language);
  response.say({ voice: 'Polly.Aditi', language }, safeText);
  addToTranscript(callSid, 'bot', responseText);
  response.pause({ length: 1 });

  // Ask follow-up: file grievance, ask another question, or get WhatsApp resources
  const followUp = language === 'hi-IN'
    ? 'Kya aap shikayat darj karna chahte hain? Do dabayein shikayat ke liye. Ya koi aur sawaal boliye. Ya Zero dabayein main menu ke liye.'
    : 'Would you like to file a grievance? Press 2 to file. Or ask another question. Press 0 for main menu.';

  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 6,
    numDigits: 1,
    language,
    speechTimeout: 'auto',
    action: '/voice/labour-rights-followup',
    method: 'POST'
  });
  gather.say({ voice: 'Polly.Aditi', language }, followUp);

  // No input → send WhatsApp and wrap up
  response.redirect('/voice/labour-rights-send');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/labour-rights-followup - Handle follow-up after rights answer
 */
router.post('/labour-rights-followup', async (req, res) => {
  const callSid = req.body.CallSid;
  const speechResult = req.body.SpeechResult || '';
  const digits = req.body.Digits || '';
  const userInput = speechResult || digits;

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';

  logTranscript(callSid, 'user', userInput);

  const response = new VoiceResponse();

  // Press 0 → main menu
  if (digits === '0') {
    setSelectedModule(callSid, null);
    response.redirect('/voice');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // Press 2 or say grievance keywords → file grievance
  if (digits === '2' || detectRightsOrGrievance(userInput) === 'grievance') {
    response.redirect('/voice/grievance-start');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // They asked another rights question
  let responseText = null;
  try {
    responseText = await getAIRightsAnswer(userInput, language);
  } catch (err) {
    logError(callSid, 'Gemini followup failed', err);
  }
  if (!responseText) {
    const topic = detectRightsTopic(userInput);
    responseText = getRightsResponse(topic, language);
  }

  const safeText = sanitizeForTwiML(responseText, language);
  response.say({ voice: 'Polly.Aditi', language }, safeText);
  addToTranscript(callSid, 'bot', responseText);

  // Loop back for more
  const continueText = language === 'hi-IN'
    ? 'Kya aur kuch jaanna hai? Do dabayein shikayat ke liye. Ya koi aur sawaal boliye.'
    : 'Anything else? Press 2 for grievance. Or ask another question.';

  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 6,
    numDigits: 1,
    language,
    speechTimeout: 'auto',
    action: '/voice/labour-rights-followup',
    method: 'POST'
  });
  gather.say({ voice: 'Polly.Aditi', language }, continueText);

  response.redirect('/voice/labour-rights-send');

  res.type('text/xml');
  res.send(response.toString());
});

// ══════════════════════════════════════════════════════════════════════
// ═══ GRIEVANCE FILING IVR ROUTES ═════════════════════════════════════
// ══════════════════════════════════════════════════════════════════════

/**
 * POST /voice/grievance-start - Start grievance filing
 * Ask worker to describe their problem
 */
router.post('/grievance-start', (req, res) => {
  const callSid = req.body.CallSid;

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';

  updateCallState(callSid, { grievanceStep: 'describe' });
  logCall(callSid, 'grievance_start', {});

  const response = new VoiceResponse();

  const promptText = language === 'hi-IN'
    ? 'Theek hai, main aapki shikayat darj karunga. Yeh shikayat seedha Labour Union ko jayegi aur aapko WhatsApp par acknowledgement milega. Kripya apni poori samasya bataiye — kya hua, kab hua, aur kahan hua. Shuru kariye.'
    : 'Okay, I will register your grievance. This grievance will go directly to the Labour Union and you will receive an acknowledgement on WhatsApp. Please describe your complete problem — what happened, when, and where. Go ahead.';

  response.say({ voice: 'Polly.Aditi', language }, promptText);
  addToTranscript(callSid, 'bot', promptText);

  const gather = response.gather({
    input: 'speech',
    timeout: 15,
    language,
    speechTimeout: 'auto',
    action: '/voice/grievance-describe',
    method: 'POST'
  });

  response.say({ voice: 'Polly.Aditi', language }, language === 'hi-IN'
    ? 'Kripya apni samasya bataiye.'
    : 'Please describe your problem.');
  response.redirect('/voice/grievance-start');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/grievance-describe - Capture grievance description
 * Auto-detect category, then ask for employer name
 */
router.post('/grievance-describe', (req, res) => {
  const callSid = req.body.CallSid;
  const speechResult = req.body.SpeechResult || '';

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';

  logTranscript(callSid, 'user', speechResult);

  if (!speechResult) {
    const response = new VoiceResponse();
    response.say({ voice: 'Polly.Aditi', language }, language === 'hi-IN'
      ? 'Main aapki awaaz nahi sun paya. Kripya apni samasya dobara bataiye.'
      : 'I could not hear you. Please describe your problem again.');
    response.redirect('/voice/grievance-start');
    res.type('text/xml');
    res.send(response.toString());
    return;
  }

  // Auto-detect category
  const category = detectGrievanceCategory(speechResult);
  const categoryLabel = getGrievanceCategoryLabel(category, language);

  updateCallState(callSid, {
    grievanceDescription: speechResult,
    grievanceCategory: category,
    grievanceCategoryLabel: categoryLabel,
    grievanceStep: 'employer'
  });

  logCall(callSid, 'grievance_described', { category, speech: speechResult });

  const response = new VoiceResponse();

  // Confirm what we understood
  const confirmText = language === 'hi-IN'
    ? `Samajh gaya. Aapki shikayat "${categoryLabel}" ke baare mein hai. Ab mujhe bataiye — aapke employer ya thekedaar ka naam kya hai?`
    : `Understood. Your grievance is about "${categoryLabel}". Now please tell me — what is your employer or contractor's name?`;

  response.say({ voice: 'Polly.Aditi', language }, confirmText);
  addToTranscript(callSid, 'bot', confirmText);

  const gather = response.gather({
    input: 'speech',
    timeout: 10,
    language,
    speechTimeout: 'auto',
    action: '/voice/grievance-employer',
    method: 'POST'
  });

  response.say({ voice: 'Polly.Aditi', language }, language === 'hi-IN'
    ? 'Employer ka naam boliye ya "nahi pata" boliye.'
    : 'Say the employer name or say "I don\'t know".');
  response.redirect('/voice/grievance-employer');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/grievance-employer - Capture employer name, ask for location
 */
router.post('/grievance-employer', (req, res) => {
  const callSid = req.body.CallSid;
  const speechResult = req.body.SpeechResult || '';

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';

  logTranscript(callSid, 'user', speechResult);

  // Store employer name (or null if unknown)
  const dontKnow = ['nahi pata', 'nahi malum', 'pata nahi', "don't know", 'dont know', 'unknown', 'nahi'];
  const employerName = dontKnow.some(kw => (speechResult || '').toLowerCase().includes(kw)) ? null : (speechResult || null);

  updateCallState(callSid, {
    grievanceEmployer: employerName,
    grievanceStep: 'location'
  });

  const response = new VoiceResponse();

  const locationPrompt = language === 'hi-IN'
    ? 'Aur kaam ki jagah kahan hai? Area ya location bataiye. Agar nahi pata to "nahi pata" boliye.'
    : 'And where is the workplace? Tell me the area or location. If you don\'t know, say "I don\'t know".';

  response.say({ voice: 'Polly.Aditi', language }, locationPrompt);
  addToTranscript(callSid, 'bot', locationPrompt);

  const gather = response.gather({
    input: 'speech',
    timeout: 10,
    language,
    speechTimeout: 'auto',
    action: '/voice/grievance-confirm',
    method: 'POST'
  });

  response.say({ voice: 'Polly.Aditi', language }, language === 'hi-IN'
    ? 'Location boliye.'
    : 'Please say the location.');
  response.redirect('/voice/grievance-confirm');

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/grievance-confirm - Confirm & file the grievance
 */
router.post('/grievance-confirm', async (req, res) => {
  const callSid = req.body.CallSid;
  const speechResult = req.body.SpeechResult || '';

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';

  logTranscript(callSid, 'user', speechResult);

  // Store location
  const dontKnow = ['nahi pata', 'nahi malum', 'pata nahi', "don't know", 'dont know', 'unknown'];
  const workLocation = dontKnow.some(kw => (speechResult || '').toLowerCase().includes(kw)) ? null : (speechResult || null);

  updateCallState(callSid, { grievanceLocation: workLocation });

  const response = new VoiceResponse();

  // Summarize before filing
  const category = state.grievanceCategory || 'other';
  const categoryLabel = state.grievanceCategoryLabel || category;
  const description = state.grievanceDescription || 'No description';
  const employer = state.grievanceEmployer || 'Nahi pata';
  const location = workLocation || 'Nahi pata';

  const summaryText = language === 'hi-IN'
    ? `Main aapki shikayat darj kar raha hoon. Category: ${categoryLabel}. Employer: ${employer}. Location: ${location}. Kripya ek minute rukiye.`
    : `I am filing your grievance. Category: ${categoryLabel}. Employer: ${employer}. Location: ${location}. Please wait a moment.`;

  response.say({ voice: 'Polly.Aditi', language }, summaryText);
  addToTranscript(callSid, 'bot', summaryText);

  // File the grievance
  const grievance = await fileGrievance({
    workerPhone: state.callerNumber || 'unknown',
    workerName: state.workerName || 'Unknown',
    category,
    description,
    employerName: state.grievanceEmployer || null,
    workLocation: workLocation || null,
    callSid,
    language
  });

  logCall(callSid, 'grievance_filed', {
    grievanceId: grievance.grievanceId,
    category,
    severity: grievance.severity
  });

  updateCallState(callSid, { grievanceId: grievance.grievanceId });

  // Announce grievance ID
  const confirmText = language === 'hi-IN'
    ? `Aapki shikayat darj ho gayi hai! Aapki Shikayat ID hai: ${grievance.grievanceId}. Yeh shikayat Labour Union ko bhej di gayi hai. Ab main aapke WhatsApp par poora acknowledgement bhej raha hoon.`
    : `Your grievance has been registered! Your Grievance ID is: ${grievance.grievanceId}. This grievance has been forwarded to the Labour Union. I am now sending the full acknowledgement to your WhatsApp.`;

  response.say({ voice: 'Polly.Aditi', language }, confirmText);
  addToTranscript(callSid, 'bot', confirmText);

  // Send WhatsApp acknowledgement
  if (state.callerNumber) {
    try {
      const ackMessage = buildGrievanceAcknowledgement(grievance, language);
      const directResult = await sendWhatsAppMessage(state.callerNumber, ackMessage);
      logCall(callSid, 'grievance_whatsapp_sent', { grievanceId: grievance.grievanceId, to: state.callerNumber });

      // If direct send failed, use event bridge
      if (!directResult) {
        await notifyGrievanceFiled({
          workerPhone: state.callerNumber,
          grievanceId: grievance.grievanceId,
          category,
          description: state.grievanceDescription
        });
      }

      // Also update DB that acknowledgement was sent
      if (!grievance._mock) {
        try {
          const GrievanceModel = require('../models/Grievance');
          await GrievanceModel.findOneAndUpdate(
            { grievanceId: grievance.grievanceId },
            { $set: { acknowledgementSent: true } }
          );
        } catch (dbErr) {
          console.error('[Grievance] Failed to update ack status:', dbErr.message);
        }
      }
    } catch (err) {
      logError(callSid, 'Failed to send grievance WhatsApp', err);
    }
  }

  // Also send rights resources
  if (state.callerNumber) {
    try {
      const rightsMsg = buildRightsWhatsAppMessage();
      const directResult = await sendWhatsAppMessage(state.callerNumber, rightsMsg);
      if (!directResult) {
        await sendRightsInfo(state.callerNumber, rightsMsg);
      }
    } catch (err) {
      logError(callSid, 'Failed to send rights WhatsApp', err);
    }
  }

  response.pause({ length: 1 });

  // Union commitment
  const unionText = language === 'hi-IN'
    ? 'Labour Union ka ek representative 48 ghante ke andar aapse contact karega. Agar urgent hai to Labour Helpline 1800-11-0039 par call karein.'
    : 'A Labour Union representative will contact you within 48 hours. If urgent, call Labour Helpline 1800-11-0039.';

  response.say({ voice: 'Polly.Aditi', language }, unionText);
  addToTranscript(callSid, 'bot', unionText);

  // Continue or end
  const continueText = language === 'hi-IN'
    ? 'Kya aur kuch madad chahiye? Zero dabayein main menu ke liye ya koi aur sawaal boliye.'
    : 'Need anything else? Press 0 for main menu or ask your question.';

  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 6,
    numDigits: 1,
    language,
    speechTimeout: 'auto',
    action: '/voice/labour-rights-continue',
    method: 'POST'
  });

  gather.say({ voice: 'Polly.Aditi', language }, continueText);

  // No response = end call
  response.say({ voice: 'Polly.Aditi', language }, language === 'hi-IN'
    ? 'Dhanyawad! Nagrik Suvidha Helpline aapki seva mein hamesha tayar hai. Aapki shikayat par kaam ho raha hai. Namaste!'
    : 'Thank you! Civic Access Helpline is always ready to serve you. Your grievance is being processed. Goodbye!');
  response.hangup();

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/labour-rights-send - Send WhatsApp resources and close
 */
router.post('/labour-rights-send', async (req, res) => {
  const callSid = req.body.CallSid;

  const state = getCallState(callSid) || {};
  const language = state.language || 'hi-IN';
  const callerNumber = state.callerNumber;

  // Send comprehensive WhatsApp message
  if (callerNumber) {
    try {
      const rightsMsg = buildRightsWhatsAppMessage();
      const directResult = await sendWhatsAppMessage(callerNumber, rightsMsg);
      if (!directResult) {
        await sendRightsInfo(callerNumber, rightsMsg);
      }
      logCall(callSid, 'labour_rights_whatsapp_sent', { to: callerNumber });
    } catch (err) {
      logError(callSid, 'Failed to send labour rights WhatsApp', err);
    }
  }

  const response = new VoiceResponse();

  const closingText = language === 'hi-IN'
    ? 'Main aapke WhatsApp par saare adhikar, helpline numbers, aur complaint portals bhej raha hoon. Apna phone check karein. Yaad rakhein, aapke haq hain — jaanein, maangein, paayein!'
    : 'I am sending all your rights information, helpline numbers, and complaint portals to your WhatsApp. Please check your phone. Remember, know your rights, demand them, and get them!';

  response.say({ voice: 'Polly.Aditi', language }, closingText);
  addToTranscript(callSid, 'bot', closingText);

  // Ask to continue or end
  const continueText = language === 'hi-IN'
    ? 'Kya aur kuch jaanna hai? Do dabayein shikayat darj karne ke liye. Zero dabayein main menu ke liye.'
    : 'Need anything else? Press 2 to file a grievance. Press 0 for main menu.';

  const gather = response.gather({
    input: 'dtmf speech',
    timeout: 6,
    numDigits: 1,
    language,
    speechTimeout: 'auto',
    action: '/voice/labour-rights-continue',
    method: 'POST'
  });

  gather.say({ voice: 'Polly.Aditi', language }, continueText);

  // No response = end call
  response.say({ voice: 'Polly.Aditi', language }, language === 'hi-IN'
    ? 'Dhanyawad! Nagrik Suvidha Helpline aapki seva mein hamesha tayar hai. Namaste!'
    : 'Thank you! Civic Access Helpline is always ready to serve you. Goodbye!');
  response.hangup();

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/labour-rights-continue - Continue or go back after labour rights
 */
router.post('/labour-rights-continue', (req, res) => {
  const callSid = req.body.CallSid;
  const digits = req.body.Digits || '';
  const speechResult = req.body.SpeechResult || '';

  const response = new VoiceResponse();

  if (digits === '0') {
    setSelectedModule(callSid, null);
    response.redirect('/voice');
  } else if (digits === '2' || detectRightsOrGrievance(speechResult) === 'grievance') {
    response.redirect('/voice/grievance-start');
  } else {
    // Another rights question — loop back
    response.redirect('/voice/labour-rights');
  }

  res.type('text/xml');
  res.send(response.toString());
});

/**
 * POST /voice/call-status - Handle call status updates
 */
router.post('/call-status', (req, res) => {
  const callSid = req.body.CallSid;
  const callStatus = req.body.CallStatus;

  logCall(callSid, 'call_status_update', { status: callStatus });

  if (callStatus === 'completed' || callStatus === 'failed' || callStatus === 'busy' || callStatus === 'no-answer') {
    const { clearCallState } = require('../services/conversationState');
    clearCallState(callSid);
    logCall(callSid, 'call_ended', { status: callStatus });
  }

  res.status(200).send('OK');
});

module.exports = router;
