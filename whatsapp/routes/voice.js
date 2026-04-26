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
  }, 'Kripya ek se saat tak koi number dabayein.');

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
      ? 'Kshama karein, main samajh nahi paya. Kripya ek se saat tak koi number dabayein.'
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

  // If supervisor module selected, redirect to Supervisor IVR
  if (module === 'supervisor') {
    response.redirect('/voice/supervisor');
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
