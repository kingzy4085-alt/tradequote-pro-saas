'use client';

import { useEffect } from 'react';

type SpeechRecognitionAlternativeLike = {
  transcript: string;
};

type SpeechRecognitionResultLike = {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
};

type SpeechRecognitionInstance = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognition(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && descriptor.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function isSupportedField(el: Element): el is HTMLInputElement | HTMLTextAreaElement {
  if (el.getAttribute('data-voice-attached') === '1') return false;
    if (el.closest('[data-voice-ignore="true"]')) return false;
  if (el.closest('form') && el.closest('form')!.querySelector('button[type="submit"], button:not([type])')) return false;

  if (el instanceof HTMLTextAreaElement) {
    return !el.disabled && !el.readOnly;
  }

  if (el instanceof HTMLInputElement) {
    if (el.disabled || el.readOnly) return false;
    const type = (el.type || 'text').toLowerCase();
    return ['text', 'search', 'email', 'url', 'tel'].includes(type);
  }

  return false;
}

export function GlobalVoiceInputs() {
  useEffect(() => {
    const SpeechRec = getSpeechRecognition();
    if (!SpeechRec) return;

    let activeBtn: HTMLButtonElement | null = null;
    let activeRec: SpeechRecognitionInstance | null = null;

    const stopActive = () => {
      if (activeRec) {
        try {
          activeRec.stop();
        } catch {
          // ignore stop errors
        }
        activeRec = null;
      }
      if (activeBtn) {
        activeBtn.setAttribute('aria-pressed', 'false');
        activeBtn.style.backgroundColor = 'rgba(245, 158, 11, 0.14)';
        activeBtn.style.borderColor = 'rgba(245, 158, 11, 0.45)';
        activeBtn.style.color = '#fbbf24';
        activeBtn.title = 'Voice to text';
        activeBtn = null;
      }
    };

    const attachButton = (field: HTMLInputElement | HTMLTextAreaElement) => {
      if (!isSupportedField(field)) return;
      field.setAttribute('data-voice-attached', '1');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Voice to text');
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('data-voice-ignore', 'true');
      btn.title = 'Voice to text';
      btn.textContent = 'Mic';

      btn.style.display = 'inline-flex';
      btn.style.alignItems = 'center';
      btn.style.justifyContent = 'center';
      btn.style.minWidth = '36px';
      btn.style.minHeight = '32px';
      btn.style.padding = '2px 8px';
      btn.style.marginLeft = '6px';
      btn.style.marginTop = '4px';
      btn.style.fontSize = '11px';
      btn.style.fontWeight = '600';
      btn.style.lineHeight = '1';
      btn.style.borderRadius = '6px';
      btn.style.border = '1px solid rgba(245, 158, 11, 0.45)';
      btn.style.backgroundColor = 'rgba(245, 158, 11, 0.14)';
      btn.style.color = '#fbbf24';
      btn.style.cursor = 'pointer';
      btn.style.verticalAlign = 'middle';
      btn.style.flexShrink = '0';

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (activeBtn === btn) {
          stopActive();
          return;
        }

        stopActive();

        const rec = new SpeechRec();
        rec.lang = navigator.language || 'en-CA';
        rec.interimResults = false;
        rec.maxAlternatives = 1;

        activeBtn = btn;
        activeRec = rec;
        btn.setAttribute('aria-pressed', 'true');
        btn.style.backgroundColor = '#d97706';
        btn.style.borderColor = '#f59e0b';
        btn.style.color = '#111827';
        btn.title = 'Listening... click to stop';

        rec.onresult = (event: SpeechRecognitionEventLike) => {
          let spoken = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            if (event.results[i].isFinal) {
              spoken += event.results[i][0].transcript;
            }
          }
          const clean = spoken.trim();
          if (clean) {
            const current = field.value || '';
            const next = current ? `${current.trimEnd()} ${clean}` : clean;
            setNativeValue(field, next);
            field.focus();
          }
        };

        rec.onerror = () => {
          stopActive();
        };

        rec.onend = () => {
          stopActive();
        };

        try {
          rec.start();
          field.focus();
        } catch {
          stopActive();
        }
      });

      field.insertAdjacentElement('afterend', btn);
    };

    const scan = (root: ParentNode) => {
      root.querySelectorAll('input, textarea').forEach((el) => {
        if (isSupportedField(el)) {
          attachButton(el);
        }
      });
    };

    scan(document.body);

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((node) => {
          if (node instanceof Element) {
            if (isSupportedField(node)) {
              attachButton(node);
            }
            scan(node);
          }
        });
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      stopActive();
      observer.disconnect();
    };
  }, []);

  return null;
}

