'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, X } from 'lucide-react';
import Portal from './Portal';
import { useLanguage } from '../lib/i18n';

// Speech recognition language for each site language (Chrome on Android supports Sinhala and Tamil)
const SPEECH_LANG = { si: 'si-LK', ta: 'ta-LK', en: 'en-IN' };

const TEXT = {
  en: { button: 'Search by voice', listening: 'Listening... say what you want', hint: 'For example: "batik saree" or "cinnamon from Matale"', noSpeech: 'I did not hear anything. Tap the microphone and try again.', blocked: 'Please allow the microphone for this website, then try again.', failed: 'Voice search did not work. Please check your internet and try again.', stop: 'Stop' },
  si: { button: 'කතා කර සොයන්න', listening: 'අහගෙන ඉන්නවා... ඔබට අවශ්‍ය දේ කියන්න', hint: 'උදාහරණ: "බතික් සාරි" හෝ "මාතලේ කුරුඳු"', noSpeech: 'කිසිවක් ඇසුණේ නැත. මයික්‍රොෆෝනය ඔබා නැවත කියන්න.', blocked: 'මෙම වෙබ් අඩවියට මයික්‍රොෆෝනය භාවිතා කිරීමට ඉඩ දී නැවත උත්සාහ කරන්න.', failed: 'කතා කර සෙවීම ක්‍රියා කළේ නැත. අන්තර්ජාලය පරීක්ෂා කර නැවත උත්සාහ කරන්න.', stop: 'නවත්වන්න' },
  ta: { button: 'குரல் மூலம் தேடு', listening: 'கேட்கிறது... உங்களுக்கு என்ன வேண்டும் என்று சொல்லுங்கள்', hint: 'உதாரணம்: "பத்திக் சேலை" அல்லது "மாத்தளை கறுவா"', noSpeech: 'எதுவும் கேட்கவில்லை. மைக்ரோஃபோனைத் தட்டி மீண்டும் சொல்லுங்கள்.', blocked: 'இந்த இணையதளத்திற்கு மைக்ரோஃபோனை அனுமதித்து மீண்டும் முயற்சிக்கவும்.', failed: 'குரல் தேடல் வேலை செய்யவில்லை. இணையத்தைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.', stop: 'நிறுத்து' },
};

const getRecognition = () => (typeof window === 'undefined' ? null : window.SpeechRecognition || window.webkitSpeechRecognition || null);

// Microphone button beside a search box. What the person says is written into the search.
export default function VoiceSearchButton({ onResult, className = '' }) {
  const { lang } = useLanguage();
  const text = TEXT[lang] || TEXT.en;
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [error, setError] = useState('');
  const recognitionRef = useRef(null);
  const resultRef = useRef('');

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSupported(Boolean(getRecognition()));
    return () => recognitionRef.current?.abort();
  }, []);

  if (!supported) return null;

  const stop = () => recognitionRef.current?.stop();
  const close = () => {
    recognitionRef.current?.abort();
    setListening(false);
    setError('');
  };

  const start = () => {
    const Recognition = getRecognition();
    if (!Recognition) return;
    recognitionRef.current?.abort();
    const recognition = new Recognition();
    recognition.lang = SPEECH_LANG[lang] || 'en-IN';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    resultRef.current = '';
    setHeard('');
    setError('');
    setListening(true);

    recognition.onresult = (event) => {
      const said = Array.from(event.results).map((result) => result[0]?.transcript || '').join(' ').trim();
      resultRef.current = said;
      setHeard(said);
    };
    recognition.onerror = (event) => {
      if (event.error === 'aborted') return;
      setError(event.error === 'no-speech' ? text.noSpeech : event.error === 'not-allowed' || event.error === 'service-not-allowed' ? text.blocked : text.failed);
    };
    recognition.onend = () => {
      const said = resultRef.current.trim();
      if (said) {
        setListening(false);
        onResult(said);
      } else {
        setError((current) => current || text.noSpeech);
      }
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setError(text.failed);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={start}
        aria-label={text.button}
        title={text.button}
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-magenta text-white shadow-md shadow-magenta/30 transition hover:bg-magenta-dark active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-turmeric ${className}`}
      >
        <Mic className="h-5 w-5" />
      </button>

      {listening && (
        <Portal>
          <div className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/55 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label={text.button} onClick={close}>
            <div className="relative w-full max-w-md rounded-[28px] bg-white p-6 text-center shadow-2xl dark:bg-ink" onClick={(event) => event.stopPropagation()}>
              <button type="button" onClick={close} aria-label={text.stop} className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-ink/50 hover:bg-ink/5">
                <X className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={error ? start : stop}
                aria-label={error ? text.button : text.stop}
                className={`relative mx-auto flex h-24 w-24 items-center justify-center rounded-full text-white shadow-xl ${error ? 'bg-ink/60' : 'bg-magenta'}`}
              >
                {!error && <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-magenta/40 motion-reduce:animate-none" />}
                <Mic className="relative h-10 w-10" />
              </button>
              <p className="mt-5 text-lg font-bold text-ink" aria-live="polite">{error || text.listening}</p>
              {heard && !error ? (
                <p className="mt-3 rounded-2xl bg-cream px-4 py-3 text-xl font-semibold text-magenta">{heard}</p>
              ) : (
                !error && <p className="mt-2 text-sm text-ink/60">{text.hint}</p>
              )}
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}
