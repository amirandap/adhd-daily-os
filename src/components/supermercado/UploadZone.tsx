import { useState, useRef, type DragEvent } from 'react';
import { Upload, Loader2 } from 'lucide-react';

// ─── Upload Zone ─────────────────────────────────────────────────────────────

export function UploadZone({
  uploading,
  onFile,
}: {
  uploading: boolean;
  onFile: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handle = (file: File | null | undefined) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.endsWith('.pdf')) {
      alert('Solo se permiten archivos PDF');
      return;
    }
    onFile(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    handle(e.dataTransfer.files?.[0]);
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onClick={() => !uploading && inputRef.current?.click()}
      className={`relative border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
        uploading ? 'cursor-wait opacity-70' : ''
      } ${
        dragging
          ? 'border-blue-400 bg-blue-50'
          : 'border-gray-300 hover:border-blue-400 hover:bg-blue-50/30'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => handle(e.target.files?.[0])}
        disabled={uploading}
      />
      {uploading ? (
        <div className="flex flex-col items-center gap-3">
          <Loader2 size={36} className="text-blue-500 animate-spin" />
          <p className="text-sm font-medium text-blue-700">Procesando PDF…</p>
          <p className="text-xs text-gray-500">Extrayendo y analizando ítems</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <div className="w-14 h-14 bg-blue-100 rounded-full flex items-center justify-center">
            <Upload size={26} className="text-blue-600" />
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-800">Subir factura PDF</p>
            <p className="text-xs text-gray-500 mt-1">
              Arrastra aquí o <span className="text-blue-600 underline">elige un archivo</span>
            </p>
          </div>
          <p className="text-xs text-gray-400">Facturas Grupo Ramos · PDF · máx 20 MB</p>
        </div>
      )}
    </div>
  );
}
