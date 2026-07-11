import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ProfileSwitcherOverlay } from './ProfileSwitcherOverlay';

type Props = {
  /** Optional extra classes for positioning within a given header. */
  className?: string;
};

/**
 * Circular avatar button that opens the profile switcher. Only rendered for a
 * signed-in parent (better-auth session) — a child on a PIN token can't switch
 * profiles, and the endpoints would 401 anyway. Shows whoever is *currently
 * active*: the child if one is being viewed, otherwise the parent.
 */
export function ProfileSwitcherButton({ className = '' }: Props) {
  const { user, betterAuthSession } = useAuth();
  const [open, setOpen] = useState(false);

  // Parent-only feature.
  if (!betterAuthSession?.user) return null;

  const activeChild = user?.role === 'child' ? user : null;
  const photo = activeChild ? activeChild.avatarUrl : betterAuthSession.user.image;
  const emoji = activeChild ? (activeChild.avatarEmoji || '🧒') : null;
  const label = activeChild ? activeChild.name : (betterAuthSession.user.name || 'Perfil');
  const initial = (betterAuthSession.user.name || '?').trim().charAt(0).toUpperCase();

  return (
    <>
      <motion.button
        type="button"
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9 }}
        onClick={() => setOpen(true)}
        className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden border-2 border-white shadow-lg flex items-center justify-center flex-shrink-0 bg-gradient-to-br from-indigo-400 to-purple-500 ${className}`}
        title={`Cambiar perfil (${label})`}
        aria-label="Cambiar perfil"
      >
        {photo ? (
          <img src={photo} alt={label} className="w-full h-full object-cover" />
        ) : emoji ? (
          <span className="text-lg">{emoji}</span>
        ) : (
          <span className="text-sm font-black text-white">{initial}</span>
        )}
        <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-white rounded-full flex items-center justify-center shadow">
          <Users size={9} className="text-gray-600" />
        </span>
      </motion.button>

      <AnimatePresence>
        {open && <ProfileSwitcherOverlay onClose={() => setOpen(false)} />}
      </AnimatePresence>
    </>
  );
}

export default ProfileSwitcherButton;
