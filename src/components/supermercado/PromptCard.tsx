import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Copy, Check, ChevronDown, ChevronUp } from 'lucide-react';
import type { CycleItem } from './types';

// ─── ChatGPT prompt builder ──────────────────────────────────────────────────

function buildStorePrompt(store: string, items: CycleItem[]): string {
  const lines = items.map(item => {
    let line = `• ${item.productName} — cantidad: ${item.requestedQuantity}`;
    if (item.maxPrice != null) line += ` (máx. $${Number(item.maxPrice).toFixed(2)})`;
    return line;
  });
  return [
    `Hola, por favor agrégame estos productos al carrito de *${store}*:`,
    ``,
    ...lines,
    ``,
    `Si algún producto no está disponible, indícamelo antes de confirmar.`,
  ].join('\n');
}

export function PromptCard({ store, items }: { store: string; items: CycleItem[] }) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const prompt = buildStorePrompt(store, items);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      // fallback for older mobile browsers
      textareaRef.current?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50 overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center gap-2 px-4 py-3 bg-indigo-100 active:bg-indigo-200 transition-colors"
      >
        <span className="text-lg">🤖</span>
        <span className="flex-1 text-left text-sm font-bold text-indigo-800 truncate">{store}</span>
        <span className="text-xs text-indigo-500 font-medium mr-1">{items.length} producto{items.length !== 1 ? 's' : ''}</span>
        {expanded ? <ChevronUp size={16} className="text-indigo-500 flex-shrink-0" /> : <ChevronDown size={16} className="text-indigo-500 flex-shrink-0" />}
      </button>

      {/* Prompt body */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="p-3 space-y-2">
              <textarea
                ref={textareaRef}
                readOnly
                value={prompt}
                rows={Math.min(12, prompt.split('\n').length + 1)}
                className="w-full text-xs font-mono bg-white border border-indigo-200 rounded-xl p-3
                           text-gray-700 resize-none leading-relaxed focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 select-all"
                onClick={e => (e.target as HTMLTextAreaElement).select()}
              />
              <button
                onClick={handleCopy}
                className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl
                            font-semibold text-sm transition-all active:scale-95
                            ${ copied
                              ? 'bg-green-500 text-white'
                              : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? '¡Copiado!' : 'Copiar prompt'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
