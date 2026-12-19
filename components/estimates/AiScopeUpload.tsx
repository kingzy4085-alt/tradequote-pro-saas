'use client';

import { useState } from 'react';
import { Loader2, Sparkles, Upload } from 'lucide-react';
import { tooBigToUpload } from '@/lib/upload-limits';

interface AiScopeUploadProps {
  onExtracted?: (data: { estimatedLabor: number; estimatedMaterials: number; description: string }) => void;
}

export function AiScopeUpload({ onExtracted }: AiScopeUploadProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Cleared so the same file can be tried again
    e.target.value = '';
    if (!file) return;
    if (tooBigToUpload([file])) return setError('That file is over 4 MB. Use a smaller file or a lower-resolution photo.');

    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/ai/extract-scope', {
        method: 'POST',
        body: formData,
      });

      const json = await res.json().catch(() => ({}));
      if (!json.success) throw new Error(json.error || 'We could not read that document. Try again in a moment.');

      if (onExtracted) {
        onExtracted(json.data);
      }
    } catch (err) {
      setError(err instanceof TypeError ? 'Network error. Check your connection and try again.' : err instanceof Error ? err.message : 'We could not read that document.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 border border-slate-700 rounded-lg bg-slate-900/50 space-y-3">
      <div className="flex items-center gap-2 text-amber-400 font-medium">
        <Sparkles className="w-5 h-5" />
        <span>Read a scope document</span>
      </div>
      <p className="text-xs text-slate-400">
        Upload a PDF or photo of the client&apos;s scope, up to 4 MB, to extract labour hours, CAD material costs, and description.
      </p>

      <label className="flex items-center justify-center gap-2 px-4 py-2.5 min-h-[48px] bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-md cursor-pointer focus-within:ring-2 focus-within:ring-amber-300 transition-colors text-sm">
        {loading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Analyzing Scope...</span>
          </>
        ) : (
          <>
            <Upload className="w-4 h-4" />
            <span>Upload Scope Document</span>
          </>
        )}
        <input
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          className="sr-only"
          onChange={handleFileChange}
          disabled={loading}
        />
      </label>

      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
