'use client';

import { useEffect, useRef, useState } from 'react';

interface SpeechResultLike {
  0?: { transcript?: string };
}

interface SpeechEventLike {
  results?: ArrayLike<SpeechResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function VoiceSearchButton({
  value,
  onChange,
  label = 'Search',
}: {
  value: string;
  onChange: (next: string) => void;
  label?: string;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRecognition = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    setSupported(true);
    const rec = new SpeechRecognition();
    rec.lang = 'en-CA';
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event: SpeechEventLike) => {
      const spoken = event.results?.[0]?.[0]?.transcript;
      if (typeof spoken === 'string' && spoken.trim()) {
        const next = value.trim() ? `${value.trim()} ${spoken.trim()}` : spoken.trim();
        onChange(next);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recRef.current = rec;

    return () => {
      try {
        rec.stop();
      } catch {
        // Ignore cleanup errors when recognition is already idle.
      }
    };
  }, [value, onChange]);

  if (!supported) return null;

  const toggle = () => {
    const rec = recRef.current;
    if (!rec) return;
    if (listening) {
      rec.stop();
      setListening(false);
    } else {
      try {
        setListening(true);
        rec.start();
      } catch {
        setListening(false);
      }
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={listening}
      aria-label={listening ? `Stop voice ${label.toLowerCase()}` : `Voice ${label.toLowerCase()}`}
      title={listening ? 'Stop listening' : 'Speak to search'}
      className="inline-flex items-center justify-center min-h-[48px] min-w-[48px] lg:min-h-0 lg:min-w-0 px-3 py-2 rounded border border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-500 text-sm whitespace-nowrap"
    >
      {listening ? 'Listening...' : 'Mic'}
    </button>
  );
}