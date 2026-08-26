import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { queryClient } from '../../config/queryClient';
import { ProfileSwitcherOverlay } from './ProfileSwitcherOverlay';
import { profilesQueryOptions } from './useProfileSwitcher';

type Props = {
  /** Optional extra classes for positioning within a given header. */
  className?: string;
};

/**
 * Circular avatar button that opens the profile switcher. Rendered for anyone
 * signed in — a parent (better-auth session) or a child (PIN JWT). Shows
 * whoever is *currently active*: the child if one is being viewed, otherwise
 * the parent. A child can switch to a sibling without a PIN; switching to a
 * parent still asks for that parent's password.
 */
export function ProfileSwitcherButton({ className = '' }: Props) {
  const { user, betterAuthSession } = useAuth();
  const [open, setOpen] = useState(false);

  const activeChild = user?.role === 'child' ? user : null;
  const parent = betterAuthSession?.user ?? null;
  const signedIn = !!parent || !!activeChild;

  // Warm the roster cache as soon as the button is on screen, so the first
  // open of the switcher already has data (no "Cargando perfiles…" spinner).
  // prefetchQuery respects staleTime, so this is a no-op once cached.
  useEffect(() => {
    if (signedIn) void queryClient.prefetchQuery(profilesQueryOptions);
  }, [signedIn]);

  // Hide only when nobody is signed in.
  if (!parent && !activeChild) return null;

  const photo = activeChild ? activeChild.avatarUrl : parent?.image;
  const emoji = activeChild ? (activeChild.avatarEmoji || '🧒') : null;
  const label = activeChild ? activeChild.name : (parent?.name || 'Perfil');
  const initial = (label || '?').trim().charAt(0).toUpperCase();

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

      {/* Rendered directly (not inside AnimatePresence): the overlay returns a
          createPortal, which AnimatePresence can't track — it would treat it as
          instantly "exited" and unmount it right after opening. The overlay
          fades itself in via its own motion.div. */}
      {open && <ProfileSwitcherOverlay onClose={() => setOpen(false)} />}
    </>
  );
}

export default ProfileSwitcherButton;
