import { FileText, Loader2 } from 'lucide-react';

interface InvoicePdfPanelProps {
  originalName: string;
  pdfBlobUrl: string | null;
}

export function InvoicePdfPanel({ originalName, pdfBlobUrl }: InvoicePdfPanelProps) {
  return (
    <div className="flex flex-col bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden h-full">
      <div className="flex-shrink-0 px-4 py-2.5 border-b border-gray-100 bg-gray-50 flex items-center gap-2">
        <FileText size={14} className="text-blue-600" />
        <span className="text-xs font-medium text-gray-700 truncate">{originalName}</span>
      </div>
      {pdfBlobUrl ? (
        <iframe
          src={pdfBlobUrl}
          title="Factura PDF"
          className="flex-1 w-full border-0"
        />
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-gray-400">
          <Loader2 size={28} className="animate-spin text-blue-400" />
          <p className="text-sm">Cargando PDF…</p>
        </div>
      )}
    </div>
  );
}
