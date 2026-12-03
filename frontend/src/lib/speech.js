'use client';

import { useSyncExternalStore } from 'react';

// Read text aloud with the browser's own voices (Web Speech API). Nothing is sent to our server.
// Phones usually have Sinhala and Tamil voices through "Google Text-to-speech"; computers often only have English.

const LANG_CODES = {
  en: ['en-LK', 'en-IN', 'en-GB', 'en-US', 'en'],
  si: ['si-LK', 'si'],
  ta: ['ta-LK', 'ta-IN', 'ta'],
};

const listeners = new Set();
let state = { speakingId: null };
const emit = () => listeners.forEach((listener) => listener());
const setState = (next) => {
  state = { ...state, ...next };
  emit();
};

export const speechSupported = () =>
  typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

// Voices load a moment after the page opens in Chrome, so wait for them (at most ~1.5 s).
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

// The best voice for a site language, or null when this device has none.
export function pickVoice(voices, lang) {
  const wanted = LANG_CODES[lang] || LANG_CODES.en;
  const norm = (code) => String(code || '').replace('_', '-').toLowerCase();
  for (const code of wanted) {
    const exact = voices.filter((v) => norm(v.lang) === code.toLowerCase());
    if (exact.length) return exact.find((v) => v.localService) || exact[0];
  }
  const base = wanted[wanted.length - 1];
  return voices.find((v) => norm(v.lang).startsWith(`${base}-`)) || null;
}

// Long text is cut into sentences: Chrome stops speaking a single long piece after about 15 seconds.
export function splitForSpeech(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const parts = clean.match(/[^.!?।෴]+[.!?।෴]*/g) || [clean];
  const chunks = [];
  for (const part of parts) {
    const piece = part.trim();
    if (!piece) continue;
    const last = chunks[chunks.length - 1];
    if (last && last.length + piece.length < 180) chunks[chunks.length - 1] = `${last} ${piece}`;
    else chunks.push(piece);
  }
  return chunks;
}

export function stopSpeaking() {
  if (speechSupported()) window.speechSynthesis.cancel();
  if (state.speakingId !== null) setState({ speakingId: null });
}

// Speaks `text` in the site language. Resolves to 'ok', 'no-voice', 'unsupported' or 'error'.
export async function speak(text, lang, id) {
  if (!speechSupported()) return 'unsupported';
  const synth = window.speechSynthesis;
  synth.cancel();

  const voices = await loadVoices();
  const voice = pickVoice(voices, lang);
  // Some Android browsers list no voices at all but can still speak, so only give up when
  // the device lists voices and none of them is for this language.
  if (!voice && voices.length > 0 && lang !== 'en') return 'no-voice';

  const chunks = splitForSpeech(text);
  if (!chunks.length) return 'ok';
  setState({ speakingId: id });

  return new Promise((resolve) => {
    let index = 0;
    const next = () => {
      if (state.speakingId !== id) return resolve('ok'); // stopped, or another button took over
      if (index >= chunks.length) {
        setState({ speakingId: null });
        return resolve('ok');
      }
      const utterance = new window.SpeechSynthesisUtterance(chunks[index]);
      index += 1;
      utterance.lang = voice?.lang || (LANG_CODES[lang] || LANG_CODES.en)[0];
      if (voice) utterance.voice = voice;
      utterance.rate = 0.9; // a little slower than normal, easier to follow
      utterance.pitch = 1;
      utterance.onend = next;
      utterance.onerror = (event) => {
        if (event.error === 'interrupted' || event.error === 'canceled') return resolve('ok');
        if (state.speakingId === id) setState({ speakingId: null });
        resolve(event.error === 'language-unavailable' || event.error === 'voice-unavailable' ? 'no-voice' : 'error');
      };
      synth.speak(utterance);
    };
    next();
  });
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// The id of the Listen button that is speaking now, or null.
export const useSpeakingId = () => useSyncExternalStore(subscribe, () => state.speakingId, () => null);

if (typeof window !== 'undefined') {
  // Don't keep talking after the person leaves the page
  window.addEventListener('pagehide', stopSpeaking);
}

// Joins pieces of text into one passage, adding a full stop only where a piece doesn't already end in one
export const joinForSpeech = (parts) =>
  parts
    .filter(Boolean)
    .map((part) => String(part).trim())
    .map((part) => (/[.!?।:]$/.test(part) ? part : `${part}.`))
    .join(' ');
