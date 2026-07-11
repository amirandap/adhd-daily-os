import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Logger } from '../../utils/logger';

const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

type Props = {
  title: string;
  /** Current photo to preview before a new one is picked. */
  currentUrl?: string | null;
  /** Emoji shown when there's no current photo. */
  fallbackEmoji?: string | null;
  /** Uploads the chosen file, returning the new photo URL. */
  onUpload: (file: File) => Promise<string>;
  onClose: () => void;
  /** Called with the new URL after a successful upload. */
  onUploaded: (url: string) => void;
};

/**
 * Shared photo-upload modal for the switcher: pick a JPG/PNG/WebP (≤2MB),
 * preview it, and upload. Used both for a child's photo and the parent's own.
 */
export function AvatarUploadModal({
  title,
  currentUrl,
  fallbackEmoji,
  onUpload,
  onClose,
  onUploaded,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);

  // Revoke the object URL when the preview changes or the modal unmounts.
  useEffect(() => {
    if (!file) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!ACCEPTED.includes(f.type)) {
      setError('Formato no permitido. Usa JPG, PNG o WebP.');
      return;
    }
    if (f.size > MAX_BYTES) {
      setError('La imagen es muy grande (máximo 2MB).');
      return;
    }
    setError('');
    setFile(f);
  };

  const submit = async () => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const url = await onUpload(file);
      onUploaded(url);
    } catch (err) {
      Logger.error('Avatar upload failed', err);
      setError(err instanceof Error ? err.message : 'No se pudo subir la imagen');
    } finally {
      setUploading(false);
    }
  };

  const shownPreview = previewUrl ?? currentUrl ?? null;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="bg-white rounded-3xl p-6 w-full max-w-xs shadow-2xl"
      onClick={(e) => e.stopPropagation()}
    >
      <h3 className="text-lg font-bold text-gray-800 text-center mb-4">{title}</h3>

      <div className="flex justify-center mb-4">
        <div className="w-32 h-32 rounded-3xl overflow-hidden bg-gray-100 flex items-center justify-center shadow-inner">
          {shownPreview ? (
            <img src={shownPreview} alt="preview" className="w-full h-full object-cover" />
          ) : (
            <span className="text-6xl">{fallbackEmoji || '📷'}</span>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 text-red-600 rounded-xl py-2 px-3 mb-3 text-sm text-center">
          {error}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED.join(',')}
        className="hidden"
        onChange={(e) => pick(e.target.files?.[0])}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="w-full mb-2 py-2.5 rounded-2xl bg-gray-100 text-gray-700 font-semibold hover:bg-gray-200 transition-colors"
      >
        {file ? 'Elegir otra' : 'Elegir foto'}
      </button>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2.5 rounded-2xl bg-gray-100 text-gray-600 font-semibold hover:bg-gray-200 transition-colors"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={!file || uploading}
          className="flex-1 py-2.5 rounded-2xl bg-purple-600 text-white font-bold hover:bg-purple-700 transition-colors disabled:opacity-40"
        >
          {uploading ? '⏳ Subiendo...' : 'Guardar'}
        </button>
      </div>
    </motion.div>
  );
}

export default AvatarUploadModal;
