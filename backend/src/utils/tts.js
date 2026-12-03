const crypto = require('crypto');

// Text-to-speech for the "Listen" buttons.
//
// Phones and computers often have no Sinhala voice built in, and their English voices vary a lot,
// so the website asks this server for an MP3 instead. Two providers:
//   - "azure": Microsoft Azure Speech neural voices (si-LK, ta-LK, en-IN). Best quality; needs
//     AZURE_SPEECH_KEY and AZURE_SPEECH_REGION. The free tier covers 500,000 characters a month.
//   - "google": the public Google Translate voice. No key needed, good for local testing and small sites,
//     but it is not an official API and may stop working or rate-limit without notice.
// TTS_PROVIDER picks one ("azure", "google" or "off"). Without it, Azure is used when a key is set,
// otherwise Google.

const LANGS = {
  si: { azureLocale: 'si-LK', azureVoice: 'si-LK-ThiliniNeural', google: 'si' },
  ta: { azureLocale: 'ta-LK', azureVoice: 'ta-LK-SaranyaNeural', google: 'ta' },
  en: { azureLocale: 'en-IN', azureVoice: 'en-IN-NeerjaNeural', google: 'en' },
};

const MAX_TEXT = 600; // characters per request; the website sends one or two sentences at a time
const GOOGLE_PIECE = 190; // Google's limit is about 200 characters per request
const CACHE_MAX_ENTRIES = 400;
const CACHE_MAX_BYTES = 40 * 1024 * 1024;

function provider() {
  const chosen = String(process.env.TTS_PROVIDER || '').trim().toLowerCase();
  if (['azure', 'google', 'off'].includes(chosen)) return chosen;
  return process.env.AZURE_SPEECH_KEY ? 'azure' : 'google';
}

const azureVoiceFor = (lang) =>
  process.env[`AZURE_SPEECH_VOICE_${lang.toUpperCase()}`] || LANGS[lang].azureVoice;

// ---------- Small in-memory cache: the Help guide and wizard steps are read again and again ----------
const cache = new Map();
let cacheBytes = 0;
function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  cache.delete(key); // move to the end (most recently used)
  cache.set(key, hit);
  return hit;
}
function cacheSet(key, buffer) {
  if (buffer.length > 4 * 1024 * 1024) return;
  cache.set(key, buffer);
  cacheBytes += buffer.length;
  while (cache.size > CACHE_MAX_ENTRIES || cacheBytes > CACHE_MAX_BYTES) {
    const [oldKey, oldValue] = cache.entries().next().value;
    cache.delete(oldKey);
    cacheBytes -= oldValue.length;
  }
}

// ---------- Text clean-up ----------
function cleanText(value) {
  return String(value || '')
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ')
    .replace(/LKR\s?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Splits text into pieces of at most `max` characters, at sentence ends, then commas, then spaces
function splitText(text, max) {
  const pieces = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    let cut = Math.max(window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! '), window.lastIndexOf('। '));
    if (cut < max * 0.4) cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '));
    if (cut < max * 0.4) cut = window.lastIndexOf(' ');
    if (cut < 1) cut = max;
    pieces.push(rest.slice(0, cut + 1).trim());
    rest = rest.slice(cut + 1).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

const escapeXml = (s) =>
  s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

async function fetchWithTimeout(url, options, ms = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function synthAzure(text, lang) {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region || !/^[a-z0-9]+$/i.test(region)) {
    const error = new Error('Azure Speech is not configured (AZURE_SPEECH_KEY and AZURE_SPEECH_REGION).');
    error.code = 'TTS_NOT_CONFIGURED';
    throw error;
  }
  const { azureLocale } = LANGS[lang];
  // A little slower than normal: easier to follow for older listeners
  const ssml =
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${azureLocale}">` +
    `<voice name="${escapeXml(azureVoiceFor(lang))}"><prosody rate="-8%">${escapeXml(text)}</prosody></voice></speak>`;
  const response = await fetchWithTimeout(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'lanka-women-emarket',
    },
    body: ssml,
  });
  if (!response.ok) throw new Error(`Azure Speech answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

// Two public addresses for the same Google voice; if one refuses, the other is tried
const GOOGLE_ENDPOINTS = [
  { url: 'https://translate.google.com/translate_tts', client: 'tw-ob' },
  { url: 'https://translate.googleapis.com/translate_tts', client: 'gtx' },
];

async function googlePiece(piece, index, total, lang) {
  const problems = [];
  for (const endpoint of GOOGLE_ENDPOINTS) {
    const params = new URLSearchParams({
      ie: 'UTF-8',
      client: endpoint.client,
      tl: LANGS[lang].google,
      q: piece,
      total: String(total),
      idx: String(index),
      textlen: String(piece.length),
    });
    try {
      const response = await fetchWithTimeout(`${endpoint.url}?${params}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          Accept: 'audio/mpeg, audio/*;q=0.9, */*;q=0.5',
        },
      });
      const type = response.headers.get('content-type') || '';
      if (response.ok && type.includes('audio')) return Buffer.from(await response.arrayBuffer());
      problems.push(`${new URL(endpoint.url).hostname} answered ${response.status} ${type}`);
    } catch (error) {
      problems.push(`${new URL(endpoint.url).hostname}: ${error.cause?.code || error.name || error.message}`);
    }
  }
  throw new Error(`Google voice failed (${problems.join('; ')})`);
}

async function synthGoogle(text, lang) {
  const pieces = splitText(text, GOOGLE_PIECE);
  const parts = [];
  for (let i = 0; i < pieces.length; i += 1) {
    parts.push(await googlePiece(pieces[i], i, pieces.length, lang));
  }
  // MP3 files are a series of frames, so pieces can simply be joined
  return Buffer.concat(parts);
}

// Returns { audio: Buffer, provider } or throws (error.code TTS_* for expected problems)
async function synthesize(rawText, lang) {
  if (!LANGS[lang]) {
    const error = new Error('Unsupported language.');
    error.code = 'TTS_BAD_LANG';
    throw error;
  }
  const text = cleanText(rawText);
  if (!text || text.length > MAX_TEXT) {
    const error = new Error(`Text must be 1 to ${MAX_TEXT} characters.`);
    error.code = 'TTS_BAD_TEXT';
    throw error;
  }
  const which = provider();
  if (which === 'off') {
    const error = new Error('Server voice is turned off (TTS_PROVIDER=off).');
    error.code = 'TTS_OFF';
    throw error;
  }
  const key = crypto.createHash('sha256').update(`${which}|${which === 'azure' ? azureVoiceFor(lang) : lang}|${text}`).digest('hex');
  const cached = cacheGet(key);
  if (cached) return { audio: cached, provider: which, key };

  const audio = which === 'azure' ? await synthAzure(text, lang) : await synthGoogle(text, lang);
  if (!audio.length) throw new Error('Empty audio');
  cacheSet(key, audio);
  return { audio, provider: which, key };
}

module.exports = { synthesize, splitText, cleanText, provider, MAX_TEXT, LANGS };
