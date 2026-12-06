import { motion, AnimatePresence } from 'framer-motion';
import { IconButton } from '../ui';
import { FileText, XCircle, AlertCircle, Loader2 } from 'lucide-react';
import type { Invoice } from './types';
import { InvoiceCard } from './InvoiceCard';
import { UploadZone } from './UploadZone';

interface InvoiceListModeProps {
  invoices: Invoice[];
  loadingList: boolean;
  uploading: boolean;
  uploadError: string | null;
  onUpload: (file: File) => void;
  onDismissError: () => void;
  onOpen: (id: number) => void;
  onDelete: (id: number) => void;
}

export function InvoiceListMode({
  invoices, loadingList, uploading, uploadError,
  onUpload, onDismissError, onOpen, onDelete,
}: InvoiceListModeProps) {
  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-4">
      {/* Upload zone */}
      <UploadZone uploading={uploading} onFile={onUpload} />

      {/* Upload error */}
      <AnimatePresence>
        {uploadError && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl p-4"
          >
            <AlertCircle size={18} className="text-red-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-red-800">Error al procesar PDF</p>
              <p className="text-xs text-red-600 mt-0.5">{uploadError}</p>
            </div>
            <IconButton label="Cerrar aviso" className="ml-auto text-red-400" onClick={onDismissError}>
              <XCircle size={16} aria-hidden="true" />
            </IconButton>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Invoices list */}
      <div className="space-y-3">
        <h2 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
          Historial ({invoices.length})
        </h2>
        {loadingList ? (
          <div className="flex justify-center py-10">
            <Loader2 size={24} className="animate-spin text-gray-400" />
          </div>
        ) : invoices.length === 0 ? (
          <div className="text-center py-12 text-gray-400">
            <FileText size={36} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm">No hay facturas importadas aún.</p>
            <p className="text-xs mt-1">Sube un PDF arriba para comenzar.</p>
          </div>
        ) : (
          invoices.map(inv => (
            <InvoiceCard
              key={inv.id}
              invoice={inv}
              onOpen={() => onOpen(inv.id)}
              onDelete={() => onDelete(inv.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}
