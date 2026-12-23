'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import SignaturePad from '@/components/signature-pad';
import { isPortalSignature } from '@/lib/portal-signature';

const input = 'w-full min-h-[48px] rounded-lg border border-gray-400 bg-white px-3 py-2 text-base text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:opacity-50';
const button = 'min-h-[48px] rounded-lg px-5 py-3 text-base font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:opacity-50 disabled:cursor-not-allowed';

/**
 * Whether the drawing has real ink spread across the box, not a tap or a dot.
 * The structural PNG check (lib/portal-signature.ts) cannot see pixels; this
 * can, in the browser that drew it. Thresholds are in image pixels, so they
 * scale with the canvas: ink must span a decent share of the box width and
 * some height, with more than a handful of marked pixels. A short signature
 * or initials still pass; a single tap does not.
 */
async function signatureHasInk(dataUrl: string): Promise<boolean> {
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('signature image'));
      image.src = dataUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx || !canvas.width || !canvas.height) return false;
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let ink = 0;
    let minX = canvas.width;
    let maxX = -1;
    let minY = canvas.height;
    let maxY = -1;
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        if (data[(y * canvas.width + x) * 4 + 3] > 0) {
          ink++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    return ink >= 40 && maxX - minX >= Math.max(24, canvas.width * 0.08) && maxY - minY >= 8;
  } catch {
    return false;
  }
}

/** The client's answer: accept with a name and drawn signature, or decline with an optional reason. */
export default function DecisionForm({ token, company }: { token: string; company: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<'accept' | 'decline'>('accept');
  const [name, setName] = useState('');
  const [signature, setSignature] = useState('');
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  // State updates are async: a fast double-tap can fire send() twice before
  // `busy` renders. The ref is the actual one-answer lock on this page; the
  // database lock is the backstop, and a 409 refresh shows the recorded answer.
  const sending = useRef(false);
  const errorRef = useRef<HTMLParagraphElement>(null);

  const locked = busy || done;

  function fail(message: string) {
    setError(message);
    // Move focus to the problem so a screen reader and a phone user both land on it.
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  async function review() {
    setError('');
    setUncertain(false);
    if (mode === 'accept' && !name.trim()) return fail('Enter the name of the person signing.');
    if (mode === 'accept' && !isPortalSignature(signature)) return fail('Draw your signature in the box first.');
    if (mode === 'accept' && !(await signatureHasInk(signature))) return fail('That signature looks like a tap or a dot. Sign your name across the box, or clear it and sign again.');
    setConfirming(true);
  }

  async function send() {
    if (sending.current || done) return;
    sending.current = true;
    setError('');
    setUncertain(false);
    setBusy(true);
    try {
      const res = await fetch(`/api/portal/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify(
          mode === 'accept'
            ? { decision: 'accepted', name: name.trim(), signature }
            : { decision: 'declined', ...(reason.trim() ? { reason: reason.trim() } : {}) }
        ),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Already answered, or the link closed under us: the page itself now
        // holds the truth, so reload it instead of inviting a retry that
        // cannot succeed. This is also the sign-after-decline path.
        if (res.status === 409 || res.status === 404) {
          setDone(true);
          router.refresh();
          return;
        }
        throw new Error(json.error ?? 'Your answer could not be saved. Try again.');
      }
      setDone(true);
      // The page now shows the recorded answer in place of this form
      router.refresh();
    } catch (err) {
      if (err instanceof TypeError) {
        // A dropped connection can mean the answer landed but the reply did
        // not. Say so honestly and offer the check, rather than claiming
        // nothing was sent and inviting a second, conflicting answer.
        setUncertain(true);
        fail('Connection problem. Your answer may or may not have been recorded. Reload this link to check before trying again — if it was recorded, the page will show it.');
      } else {
        fail(err instanceof Error ? err.message : 'Your answer could not be saved.');
      }
      setBusy(false);
      setConfirming(false);
      sending.current = false;
    }
  }

  if (done) {
    return (
      <section role="status" className="rounded-xl border-2 border-black p-5 text-base print:hidden">
        <p className="font-bold text-black">Answer sent.</p>
        <p className="mt-1">Reloading this page to show your recorded answer…</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="portal-answer-heading" className="rounded-xl border-2 border-black p-5 print:hidden">
      <h2 id="portal-answer-heading" className="text-lg font-bold text-black mb-3">
        Your answer
      </h2>
      <div role="group" aria-label="Accept or decline" className="grid grid-cols-2 gap-3 mb-5">
        {(['accept', 'decline'] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            disabled={locked}
            onClick={() => {
              setMode(m);
              setError('');
              setConfirming(false);
            }}
            className={`${button} border-2 ${mode === m ? 'border-black bg-black text-white' : 'border-gray-400 bg-white text-black'}`}
          >
            {m === 'accept' ? 'Accept' : 'Decline'}
          </button>
        ))}
      </div>

      {mode === 'accept' ? (
        <div className="space-y-4">
          <div>
            <label htmlFor="signer" className="block text-sm font-semibold text-black mb-1">
              Your full name
            </label>
            <input
              id="signer"
              className={input}
              value={name}
              maxLength={200}
              autoComplete="name"
              required
              aria-required="true"
              disabled={locked}
              onChange={(e) => {
                setName(e.target.value);
                setConfirming(false);
              }}
            />
          </div>
          <div>
            <p id="signature-label" className="text-sm font-semibold text-black mb-1">
              Sign here
            </p>
            <div role="group" aria-labelledby="signature-label" aria-describedby="signature-help">
              <SignaturePad
                onChange={(value) => {
                  setSignature(value);
                  setConfirming(false);
                }}
              />
            </div>
            <p id="signature-help" className="text-sm mt-1">
              Sign with your finger or mouse, across the box.
            </p>
          </div>
          <p className="text-sm">By accepting you agree to the scope, price and terms above. Your answer is recorded on {company}&apos;s copy of this proposal, and this link cannot be used to change it afterwards.</p>
        </div>
      ) : (
        <div>
          <label htmlFor="reason" className="block text-sm font-semibold text-black mb-1">
            Reason (optional)
          </label>
          <textarea
            id="reason"
            className={`${input} min-h-[96px]`}
            value={reason}
            maxLength={2000}
            disabled={locked}
            onChange={(e) => {
              setReason(e.target.value);
              setConfirming(false);
            }}
          />
          <p className="text-sm mt-2">Declining is recorded on {company}&apos;s copy of this proposal, and this link cannot be used to change it afterwards.</p>
        </div>
      )}

      {error && (
        <p ref={errorRef} tabIndex={-1} role="alert" className="mt-4 rounded-lg border border-red-700 bg-red-50 px-3 py-2 text-base text-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-800">
          {error}
        </p>
      )}
      {uncertain && (
        <button type="button" onClick={() => router.refresh()} className={`${button} mt-3 w-full sm:w-auto border-2 border-black bg-white text-black`}>
          Reload to check my answer
        </button>
      )}

      {confirming && !locked ? (
        <div className="mt-5 rounded-lg border border-gray-400 bg-gray-50 p-4">
          <p className="text-base text-black">
            {mode === 'accept' ? (
              <>
                Accept this proposal as <strong>{name.trim()}</strong>? This records your signature and cannot be undone from this link.
              </>
            ) : (
              <>Decline this proposal? This is recorded and cannot be undone from this link.</>
            )}
          </p>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button type="button" onClick={send} className={`${button} ${mode === 'accept' ? 'bg-green-700 text-white hover:bg-green-800' : 'bg-gray-800 text-white hover:bg-black'}`}>
              {mode === 'accept' ? 'Yes, accept and sign' : 'Yes, decline'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={`${button} border-2 border-gray-400 bg-white text-black`}>
              Go back
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={review} disabled={locked} className={`${button} mt-5 w-full sm:w-auto ${mode === 'accept' ? 'bg-green-700 text-white hover:bg-green-800' : 'bg-gray-800 text-white hover:bg-black'}`}>
          {busy ? 'Sending…' : mode === 'accept' ? 'Accept and sign' : 'Decline this proposal'}
        </button>
      )}
    </section>
  );
}
