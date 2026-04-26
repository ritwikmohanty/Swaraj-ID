/**
 * Audio Transcription Service
 * Downloads voice notes from Twilio media URLs and transcribes them
 * using Groq's Whisper Large v3 Turbo model.
 */

const Groq = require('groq-sdk');
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const WHISPER_MODEL = 'whisper-large-v3-turbo';

let groqClient = null;

function getClient() {
  if (!process.env.GROQ_API_KEY) return null;
  if (!groqClient) {
    groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  }
  return groqClient;
}

/**
 * Download a file from a URL, following redirects.
 * Authenticates with Twilio credentials for media URLs.
 * @param {string} url - The URL to download
 * @returns {Promise<string>} - Path to temporary file
 */
function downloadFile(url) {
  return new Promise((resolve, reject) => {
    const tmpFile = path.join(os.tmpdir(), `twilio_audio_${Date.now()}.ogg`);
    const writeStream = fs.createWriteStream(tmpFile);

    const options = {};
    // Add Twilio auth for Twilio media URLs
    if (url.includes('api.twilio.com') || url.includes('media.twiliocdn.com')) {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const token = process.env.TWILIO_AUTH_TOKEN;
      if (sid && token) {
        const auth = Buffer.from(`${sid}:${token}`).toString('base64');
        const parsedUrl = new URL(url);
        options.hostname = parsedUrl.hostname;
        options.path = parsedUrl.pathname + parsedUrl.search;
        options.headers = { 'Authorization': `Basic ${auth}` };
      }
    }

    const protocol = url.startsWith('https') ? https : http;

    const makeRequest = (requestUrl, depth = 0) => {
      if (depth > 5) {
        reject(new Error('Too many redirects'));
        return;
      }

      const parsedUrl = new URL(requestUrl);
      const reqOptions = {
        hostname: parsedUrl.hostname,
        path: parsedUrl.pathname + parsedUrl.search,
        headers: options.headers || {}
      };

      const reqProtocol = requestUrl.startsWith('https') ? https : http;

      reqProtocol.get(reqOptions, (response) => {
        // Follow redirects
        if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
          makeRequest(response.headers.location, depth + 1);
          return;
        }

        if (response.statusCode !== 200) {
          reject(new Error(`Download failed: HTTP ${response.statusCode}`));
          return;
        }

        response.pipe(writeStream);
        writeStream.on('finish', () => {
          writeStream.close();
          resolve(tmpFile);
        });
        writeStream.on('error', (err) => {
          fs.unlink(tmpFile, () => { });
          reject(err);
        });
      }).on('error', (err) => {
        fs.unlink(tmpFile, () => { });
        reject(err);
      });
    };

    makeRequest(url);
  });
}

/**
 * Transcribe a voice note from a Twilio media URL.
 * @param {string} mediaUrl - Twilio media URL for the audio
 * @param {string} mediaContentType - MIME type (audio/ogg, audio/mpeg, etc.)
 * @returns {Promise<string|null>} - Transcribed text or null on failure
 */
async function transcribeVoiceNote(mediaUrl, mediaContentType) {
  const client = getClient();
  if (!client) {
    console.error('[Transcribe] No Groq API key configured');
    return null;
  }

  let tmpFile = null;
  try {
    // Download the audio file
    console.log('[Transcribe] Downloading audio from:', mediaUrl);
    tmpFile = await downloadFile(mediaUrl);

    // Determine file extension from content type
    const extMap = {
      'audio/ogg': '.ogg',
      'audio/mpeg': '.mp3',
      'audio/mp4': '.m4a',
      'audio/wav': '.wav',
      'audio/webm': '.webm',
      'audio/amr': '.amr',
      'audio/3gpp': '.3gp',
      'audio/aac': '.aac',
      'video/mp4': '.mp4'
    };

    const ext = extMap[mediaContentType] || '.ogg';
    const renamedFile = tmpFile.replace(/\.\w+$/, ext);
    if (renamedFile !== tmpFile) {
      fs.renameSync(tmpFile, renamedFile);
      tmpFile = renamedFile;
    }

    const fileSize = fs.statSync(tmpFile).size;
    console.log(`[Transcribe] Audio file: ${tmpFile} (${fileSize} bytes, ${mediaContentType})`);

    if (fileSize < 100) {
      console.error('[Transcribe] Audio file too small, likely empty');
      return null;
    }

    // Transcribe using Groq Whisper
    const transcription = await client.audio.transcriptions.create({
      file: fs.createReadStream(tmpFile),
      model: WHISPER_MODEL,
      language: 'hi',           // Hindi primary
      response_format: 'text'
    });

    const text = typeof transcription === 'string'
      ? transcription.trim()
      : (transcription.text || '').trim();

    console.log('[Transcribe] Result:', text);
    return text || null;

  } catch (err) {
    console.error('[Transcribe] Error:', err.message);
    return null;
  } finally {
    // Clean up temp file
    if (tmpFile && fs.existsSync(tmpFile)) {
      try { fs.unlinkSync(tmpFile); } catch { }
    }
  }
}

module.exports = {
  transcribeVoiceNote,
  downloadFile
};
