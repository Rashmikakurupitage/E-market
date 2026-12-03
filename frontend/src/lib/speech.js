'use client';

import { useSyncExternalStore } from 'react';
import API from './api';

// Reads text aloud for the "Listen" buttons.
//
// 1. First choice: our own server (GET /api/tts) returns a natural-sounding MP3 for Sinhala, Tamil or English.
//    This works the same on every phone and computer, even ones with no Sinhala voice installed.
// 2. Backup: the device's own voices (Web Speech API), used only when the server voice can't be reached.
//    The clearest available voice is chosen (Google / Microsoft "Natural" / Apple "Enhanced" voices first).

const LANG_CODES = {
  en: ['en-IN', 'en-GB', 'en-LK', 'en-US', 'en-AU', 'en'],
  si: ['si-LK', 'si'],
  ta: ['ta-LK', 'ta-IN', 'ta'],
};
const PLAYBACK_RATE = 0.95; // a touch slower than normal: easier to follow, still natural
const CHUNK_MAX = 280; // characters per server request (the server accepts up to 600)

const listeners = new Set();
let state = { speakingId: null, loadingId: null };
const emit = () => listeners.forEach((listener) => listener());
const setState = (next) => {
  state = { ...state, ...next };
  emit();
};

export const speechSupported = () =>
  typeof window !== 'undefined' && (typeof window.Audio === 'function' || 'speechSynthesis' in window);

const browserSpeechSupported = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

// ---------- Text clean-up, so voices read words and not symbols ----------
const SPOKEN = {
  en: { rupees: 'rupees', eg: 'for example' },
  si: { rupees: 'රුපියල්', eg: 'උදාහරණයක් ලෙස' },
  ta: { rupees: 'ரூபாய்', eg: 'உதாரணமாக' },
};

export function cleanForSpeech(text, lang = 'en') {
  const words = SPOKEN[lang] || SPOKEN.en;
  return String(text || '')
    .replace(/\{\w+\}/g, '') // leftover {placeholders}
    .replace(/\bLKR\s?([\d,]+(?:\.\d+)?)/g, (_, n) => `${n.replace(/,/g, '')} ${words.rupees}`)
    .replace(/\bRs\.?\s?([\d,]+(?:\.\d+)?)/gi, (_, n) => `${n.replace(/,/g, '')} ${words.rupees}`)
    .replace(/\be\.g\.\s?/gi, `${words.eg}, `)
    .replace(/\s*>\s*/g, ', ') // "Settings > Text-to-speech" → "Settings, Text-to-speech"
    .replace(/[“”"*_#|~^<>[\]{}]/g, ' ')
    .replace(/\s*\.(\s*\.)+/g, '.') // ". ." → "."
    .replace(/\s+/g, ' ')
    .trim();
}

// Cuts text into pieces at sentence ends (then commas, then spaces), each at most `max` characters
export function splitForSpeech(text, max = CHUNK_MAX) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?।෴]+[.!?।෴]*/g) || [clean];
  const pieces = [];
  for (const raw of sentences) {
    let sentence = raw.trim();
    while (sentence.length > max) {
      const window = sentence.slice(0, max + 1);
      let cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '));
      if (cut < max * 0.4) cut = window.lastIndexOf(' ');
      if (cut < 1) cut = max;
      pieces.push(sentence.slice(0, cut + 1).trim());
      sentence = sentence.slice(cut + 1).trim();
    }
    if (sentence) pieces.push(sentence);
  }
  // Join short sentences so the voice doesn't pause too often
  const chunks = [];
  for (const piece of pieces) {
    const last = chunks[chunks.length - 1];
    if (last && last.length + piece.length + 1 <= max) chunks[chunks.length - 1] = `${last} ${piece}`;
    else chunks.push(piece);
  }
  return chunks;
}

// Joins pieces of text into one passage, adding a full stop only where a piece doesn't already end in one
export const joinForSpeech = (parts) =>
  parts
    .filter(Boolean)
    .map((part) => String(part).trim())
    .filter(Boolean)
    .map((part) => (/[.!?।:]$/.test(part) ? part : `${part}.`))
    .join(' ');

// ---------- Server voice ----------
const ttsUrl = (lang, text) => {
  const base = String(API.defaults.baseURL || '/api').replace(/\/$/, '');
  return `${base}/tts?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(text)}`;
};

let audioEl = null;
const getAudio = () => {
  if (!audioEl) {
    audioEl = new window.Audio();
    audioEl.preload = 'auto';
  }
  return audioEl;
};

// Downloaded pieces, kept for this visit so pressing Listen again starts at once
const blobCache = new Map();
const BLOB_CACHE_MAX = 60;
function prefetch(url) {
  if (blobCache.has(url)) return blobCache.get(url);
  const promise = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`tts ${response.status}`);
      return response.blob();
    })
    .then((blob) => URL.createObjectURL(blob));
  promise.catch(() => blobCache.delete(url));
  blobCache.set(url, promise);
  if (blobCache.size > BLOB_CACHE_MAX) {
    const [oldUrl, oldPromise] = blobCache.entries().next().value;
    blobCache.delete(oldUrl);
    oldPromise.then((objectUrl) => URL.revokeObjectURL(objectUrl)).catch(() => {});
  }
  return promise;
}

let run = 0; // goes up on every new Listen press or Stop, so older runs know to quit
let finishCurrent = null; // ends the piece that is playing now

function playPiece(audio, src, myRun) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      audio.onended = null;
      audio.onerror = null;
      audio.onplaying = null;
      finishCurrent = null;
    };
    finishCurrent = () => {
      cleanup();
      resolve('stopped');
    };
    audio.onplaying = () => {
      if (run === myRun && state.loadingId !== null) setState({ loadingId: null });
    };
    audio.onended = () => {
      cleanup();
      resolve('ended');
    };
    audio.onerror = () => {
      cleanup();
      reject(new Error('audio error'));
    };
    audio.src = src;
    audio.playbackRate = PLAYBACK_RATE;
    if ('preservesPitch' in audio) audio.preservesPitch = true;
    // play() must start inside the button press on iPhones, so this is not awaited before it runs
    const started = audio.play();
    if (started?.catch) {
      started.catch((error) => {
        if (error?.name === 'AbortError') return; // a newer press replaced this one
        cleanup();
        reject(error);
      });
    }
  });
}

// After a failure, asks the server once more to find out why, so the button can say what to fix
export async function diagnoseServerVoice(lang = 'si') {
  try {
    const response = await fetch(ttsUrl(lang, lang === 'si' ? 'ආයුබෝවන්' : lang === 'ta' ? 'வணக்கம்' : 'Hello'), { cache: 'no-store' });
    if (response.ok) return 'play-blocked';
    if (response.status === 404) return 'backend-old';
    if (response.status === 429) return 'busy';
    let code = '';
    try {
      code = (await response.json())?.code || '';
    } catch {}
    if (code === 'TTS_OFF' || code === 'TTS_NOT_CONFIGURED') return 'voice-off';
    return 'voice-blocked';
  } catch {
    return 'no-server';
  }
}

async function speakWithServer(chunks, lang, myRun) {
  const audio = getAudio();
  const urls = chunks.map((chunk) => ttsUrl(lang, chunk));
  let played = 0;
  for (let i = 0; i < urls.length; i += 1) {
    if (run !== myRun) return { status: 'stopped', played };
    if (urls[i + 1]) prefetch(urls[i + 1]); // download the next piece while this one plays
    let src = urls[i];
    if (i > 0) {
      try {
        src = await prefetch(urls[i]);
      } catch {
        return { status: 'failed', played };
      }
      if (run !== myRun) return { status: 'stopped', played };
    }
    try {
      const result = await playPiece(audio, src, myRun);
      if (result === 'stopped') return { status: 'stopped', played };
    } catch {
      return { status: 'failed', played };
    }
    played += 1;
  }
  return { status: 'done', played };
}

// ---------- Device voice (backup) ----------
function loadVoices() {
  const synth = window.speechSynthesis;
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener?.('voiceschanged', done);
      resolve(synth.getVoices());
    };
    synth.addEventListener?.('voiceschanged', done);
    setTimeout(done, 1500);
  });
}

// The clearest voice for a site language, or null when this device has none
export function pickVoice(voices, lang) {
  const wanted = LANG_CODES[lang] || LANG_CODES.en;
  const base = wanted[wanted.length - 1];
  const norm = (code) => String(code || '').replace('_', '-').toLowerCase();
  let best = null;
  let bestScore = -Infinity;
  for (const voice of voices) {
    const code = norm(voice.lang);
    if (code !== base && !code.startsWith(`${base}-`)) continue;
    const rank = wanted.findIndex((w) => w.toLowerCase() === code);
    let score = rank === -1 ? 0 : (wanted.length - rank) * 10;
    const name = String(voice.name || '');
    if (/natural|neural|online|enhanced|premium|wavenet/i.test(name)) score += 60;
    if (/google/i.test(name)) score += 45;
    if (/microsoft/i.test(name)) score += 10;
    if (/espeak|compact|eloquence|novelty|whisper|bad news|bells|bubbles|cellos|zarvox|trinoids|albert|jester|organ|superstar|wobble/i.test(name)) score -= 80;
    if (voice.default) score += 2;
    if (score > bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  return best;
}

async function speakWithDevice(chunks, lang, myRun) {
  if (!browserSpeechSupported()) return 'unsupported';
  const synth = window.speechSynthesis;
  synth.cancel();
  const voices = await loadVoices();
  const voice = pickVoice(voices, lang);
  if (!voice && (voices.length > 0 || lang !== 'en')) return 'no-voice';
  if (run !== myRun) return 'ok';
  setState({ loadingId: null });

  return new Promise((resolve) => {
    let index = 0;
    const next = () => {
      if (run !== myRun) return resolve('ok');
      if (index >= chunks.length) return resolve('ok');
      const utterance = new window.SpeechSynthesisUtterance(chunks[index]);
      index += 1;
      utterance.lang = voice?.lang || (LANG_CODES[lang] || LANG_CODES.en)[0];
      if (voice) utterance.voice = voice;
      utterance.rate = 0.92;
      utterance.pitch = 1;
      utterance.onend = next;
      utterance.onerror = (event) => {
        if (event.error === 'interrupted' || event.error === 'canceled') return resolve('ok');
        resolve(event.error === 'language-unavailable' || event.error === 'voice-unavailable' ? 'no-voice' : 'error');
      };
      synth.speak(utterance);
    };
    next();
  });
}

// ---------- Public ----------
export function stopSpeaking() {
  run += 1;
  finishCurrent?.();
  if (audioEl) {
    audioEl.pause();
    audioEl.removeAttribute('src');
    audioEl.load?.();
  }
  if (browserSpeechSupported()) window.speechSynthesis.cancel();
  if (state.speakingId !== null || state.loadingId !== null) setState({ speakingId: null, loadingId: null });
}

// Speaks `text` in the site language. Resolves to 'ok', or 'no-voice:<reason>' when neither the server nor the
// device could speak (reason: no-server, backend-old, voice-blocked, voice-off, busy or play-blocked).
// Call it straight from a button press (no await before it), so phones allow the sound to start.
export async function speak(text, lang, id) {
  stopSpeaking();
  const myRun = run;
  const chunks = splitForSpeech(cleanForSpeech(text, lang));
  if (!chunks.length) return 'ok';
  setState({ speakingId: id, loadingId: id });

  let result = 'ok';
  const server = typeof window.Audio === 'function' ? await speakWithServer(chunks, lang, myRun) : { status: 'failed', played: 0 };
  if (server.status === 'failed' && run === myRun) {
    // No internet or the server voice is off: carry on with the device's own voice
    result = await speakWithDevice(chunks.slice(server.played), lang, myRun);
    if (result !== 'ok' && run === myRun) {
      const reason = await diagnoseServerVoice(lang);
      if (typeof console !== 'undefined') console.warn(`[Listen] server voice failed: ${reason}`);
      result = `no-voice:${reason}`;
    }
  }
  if (run === myRun) setState({ speakingId: null, loadingId: null });
  return result;
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// The id of the Listen button that is speaking now, or null; and the one still loading its first sound
export const useSpeakingId = () => useSyncExternalStore(subscribe, () => state.speakingId, () => null);
export const useLoadingId = () => useSyncExternalStore(subscribe, () => state.loadingId, () => null);

if (typeof window !== 'undefined') {
  // Don't keep talking after the person leaves the page
  window.addEventListener('pagehide', stopSpeaking);
}
