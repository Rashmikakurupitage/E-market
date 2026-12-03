'use client';

import { useId, useState } from 'react';
import { LoaderCircle, Square, Volume2 } from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { speak, speechSupported, stopSpeaking, useLoadingId, useSpeakingId } from '../lib/speech';
import { useHydrated } from '../lib/auth';

const TEXT = {
  en: {
    listen: 'Listen',
    stop: 'Stop',
    listenTo: 'Read this aloud',
    loading: 'Loading the voice...',
    noVoice: 'Could not load the voice. Please check your internet connection and try again.',
    unsupported: 'Reading aloud does not work in this browser. Try Google Chrome.',
    error: 'Could not read this aloud. Please try again.',
  },
  si: {
    listen: 'අහන්න',
    stop: 'නවත්වන්න',
    listenTo: 'මෙය කියවා අහන්න',
    loading: 'හඬ ලැබෙමින්...',
    noVoice: 'සිංහල හඬ ලබා ගැනීමට නොහැකි විය. අන්තර්ජාල සම්බන්ධතාවය පරීක්ෂා කර නැවත උත්සාහ කරන්න.',
    unsupported: 'මෙම බ්‍රව්සරයේ කියවා දීම ක්‍රියා නොකරයි. Google Chrome භාවිතා කරන්න.',
    error: 'කියවා දීමට නොහැකි විය. නැවත උත්සාහ කරන්න.',
  },
  ta: {
    listen: 'கேளுங்கள்',
    stop: 'நிறுத்து',
    listenTo: 'இதை உரக்கப் படிக்கவும்',
    loading: 'குரல் ஏற்றப்படுகிறது...',
    noVoice: 'தமிழ் குரலைப் பெற முடியவில்லை. இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.',
    unsupported: 'இந்த உலாவியில் உரக்கப் படித்தல் இயங்காது. Google Chrome ஐப் பயன்படுத்தவும்.',
    error: 'படிக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.',
  },
};

// A short reason after the message, so whoever runs the website knows what to fix
const HINTS = {
  en: {
    'no-server': 'the website server could not be reached',
    'backend-old': 'restart the backend server so it has the new voice feature',
    'voice-blocked': 'the voice service did not answer; see the backend window',
    'voice-off': 'the server voice is turned off',
    busy: 'too many requests, try again in a minute',
    'play-blocked': 'this browser blocked the sound',
  },
  si: {
    'no-server': 'වෙබ් සර්වරයට සම්බන්ධ විය නොහැක',
    'backend-old': 'නව හඬ විශේෂාංගය සඳහා backend සර්වරය නැවත ආරම්භ කරන්න',
    'voice-blocked': 'හඬ සේවාව පිළිතුරු දුන්නේ නැත; backend කවුළුව බලන්න',
    'voice-off': 'සර්වර හඬ අක්‍රිය කර ඇත',
    busy: 'ඉල්ලීම් වැඩියි, මිනිත්තුවකින් නැවත උත්සාහ කරන්න',
    'play-blocked': 'මෙම බ්‍රව්සරය ශබ්දය අවහිර කළා',
  },
};

// A big, friendly "Listen" button that reads `text` aloud in the site language.
//   text: a string, or a function that returns the string when pressed (so it is always up to date)
//   size: "md" (default) or "sm"
//   label: what is being read, for screen readers (e.g. the product name)
export default function ListenButton({ text, size = 'md', label, className = '' }) {
  const { lang } = useLanguage();
  const s = TEXT[lang] || TEXT.en;
  const id = useId();
  const speakingId = useSpeakingId();
  const hydrated = useHydrated();
  const [problem, setProblem] = useState('');
  const loadingId = useLoadingId();
  const speaking = speakingId === id;
  const loading = speaking && loadingId === id;

  // Hidden until the page has loaded in the browser, and on browsers that can't speak at all
  if (!hydrated || !speechSupported()) return null;

  const toggle = async () => {
    setProblem('');
    if (speaking) {
      stopSpeaking();
      return;
    }
    const value = typeof text === 'function' ? text() : text;
    // speak() starts the sound straight away; phones only allow sound that starts inside a tap
    const result = await speak(value, lang, id);
    if (result === 'ok') return;
    const reason = result.startsWith('no-voice:') ? result.slice(9) : '';
    setProblem(`${s.noVoice}${reason ? ` (${HINTS[lang]?.[reason] || HINTS.en[reason] || reason})` : ''}`);
  };

  const small = size === 'sm';
  return (
    <span className={`listen-button inline-flex max-w-full flex-col items-start gap-1.5 ${className}`}>
      <button
        type="button"
        onClick={toggle}
        aria-pressed={speaking}
        aria-label={`${speaking ? s.stop : s.listenTo}${label ? `: ${label}` : ''}`}
        title={speaking ? s.stop : s.listenTo}
        className={`no-glass group inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-bold transition-all duration-200 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-magenta active:scale-95 ${
          small ? 'min-h-10 px-3.5 py-2 text-sm' : 'min-h-12 px-5 py-3 text-base'
        } ${
          speaking
            ? 'bg-magenta text-white shadow-lg shadow-magenta/30'
            : 'bg-magenta/10 text-magenta ring-1 ring-magenta/25 hover:bg-magenta hover:text-white dark:bg-magenta/20 dark:text-pink-200 dark:ring-magenta/40 dark:hover:text-white'
        }`}
      >
        <span className="relative flex items-center justify-center">
          {loading ? (
            <LoaderCircle className={`${small ? 'h-5 w-5' : 'h-6 w-6'} animate-spin`} />
          ) : speaking ? (
            <Square className={small ? 'h-4 w-4 fill-current' : 'h-5 w-5 fill-current'} />
          ) : (
            <Volume2 className={small ? 'h-5 w-5' : 'h-6 w-6'} />
          )}
          {speaking && !loading && (
            <span aria-hidden="true" className="listen-pulse absolute inset-[-6px] rounded-full ring-2 ring-white/70" />
          )}
        </span>
        <span>{loading ? s.loading : speaking ? s.stop : s.listen}</span>
      </button>
      {problem && (
        <span role="status" className="max-w-xs rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium leading-snug text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-800/50">
          {problem}
        </span>
      )}
    </span>
  );
}
