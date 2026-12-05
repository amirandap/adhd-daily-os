import { motion } from 'framer-motion';
import { Pencil } from 'lucide-react';

type Props = {
  name: string;
  /** Uploaded photo path; when absent we fall back to the emoji/initial. */
  avatarUrl?: string | null;
  /** Emoji fallback for children (parents fall back to their initial). */
  avatarEmoji?: string | null;
  kind: 'child' | 'parent' | 'special';
  isCurrent?: boolean;
  isBusy?: boolean;
  onClick: () => void;
  /** When provided, shows a pencil affordance to edit this profile's photo. */
  onEdit?: () => void;
};

/**
 * One Netflix-style profile tile: a large rounded photo (or emoji/initial
 * fallback), the name below, an optional "TÚ" badge on the active profile, and
 * an optional pencil to edit the photo. Presentational only.
 */
export function ProfileTile({
  name,
  avatarUrl,
  avatarEmoji,
  kind,
  isCurrent = false,
  isBusy = false,
  onClick,
  onEdit,
}: Props) {
  const initial = name.trim().charAt(0).toUpperCase() || '?';

  return (
    <div className="flex flex-col items-center gap-2 w-24 sm:w-28">
      <div className="relative">
        <motion.button
          type="button"
          onClick={onClick}
          disabled={isBusy}
          whileHover={{ scale: 1.06 }}
          whileTap={{ scale: 0.95 }}
          className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-3xl overflow-hidden shadow-lg flex items-center justify-center
            ${isCurrent ? 'ring-4 ring-yellow-400' : 'ring-2 ring-white/60 hover:ring-white'}
            ${kind === 'parent'
              ? 'bg-gradient-to-br from-indigo-400 to-purple-500'
              : kind === 'special'
              ? 'bg-gradient-to-br from-emerald-400 to-green-500'
              : 'bg-gradient-to-br from-pink-400 to-rose-500'}
            transition-all disabled:opacity-60`}
          aria-label={`Entrar como ${name}`}
        >
          {avatarUrl ? (
            <img src={avatarUrl} alt={name} className="w-full h-full object-cover" />
          ) : avatarEmoji ? (
            <span className="text-5xl sm:text-6xl select-none">{avatarEmoji}</span>
          ) : (
            <span className="text-4xl sm:text-5xl font-black text-white select-none">{initial}</span>
          )}

          {isBusy && (
            <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
              <span className="text-2xl motion-safe:animate-pulse">⏳</span>
            </div>
          )}
        </motion.button>

        {isCurrent && (
          <span className="absolute -top-2 -right-2 bg-yellow-400 text-yellow-900 text-xs font-black px-2 py-0.5 rounded-full shadow">
            TÚ
          </span>
        )}

        {onEdit && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onEdit(); }}
            className="group absolute -bottom-3 -right-3 w-11 h-11 min-h-11 min-w-11 flex items-center justify-center"
            aria-label={`Cambiar foto de ${name}`}
            title="Cambiar foto"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white shadow-md group-hover:bg-gray-100 group-active:bg-gray-200 transition-colors"><Pencil size={14} className="text-gray-700" /></span>
          </button>
        )}
      </div>

      <span className="text-sm font-semibold text-white/90 truncate w-full text-center drop-shadow">
        {name}
      </span>
    </div>
  );
}

export default ProfileTile;
