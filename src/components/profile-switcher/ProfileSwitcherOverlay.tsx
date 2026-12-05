import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X, MapIcon, Calendar, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { authClient } from '../../core/services/auth-client';
import {
  ProfileRepository,
  AUTH_EXPIRED_EVENT,
  type ProfileChild,
  type ProfileParent,
} from '../../core/services/api.service';
import { useModalA11y } from '../../hooks/useModalA11y';
import { useProfileSwitcher } from './useProfileSwitcher';
import { ProfileTile } from './ProfileTile';
import { AvatarUploadModal } from './AvatarUploadModal';
import { ParentPasswordPrompt } from './ParentPasswordPrompt';

type Props = { onClose: () => void };

type View =
  | { type: 'grid' }
  | { type: 'parentPassword'; parent: ProfileParent }
  | { type: 'uploadChild'; child: ProfileChild }
  | { type: 'uploadSelf' };

/**
 * The "¿Quién eres?" overlay: a grid of children + parent profiles. Children
 * switch instantly (no PIN); the current parent's own tile edits their photo;
 * another parent's tile asks for their password; each child tile has a pencil
 * to set its photo. Rendered in a portal so it escapes header stacking.
 */
export function ProfileSwitcherOverlay({ onClose }: Props) {
  const navigate = useNavigate();
  const { betterAuthSession } = useAuth();
  const {
    profiles, loading, error, switchingId,
    load, switchToChild, currentChildId, currentParentId,
  } = useProfileSwitcher();
  const [view, setView] = useState<View>({ type: 'grid' });
  const dialogRef = useModalA11y<HTMLDivElement>({ isOpen: true, onClose, closeOnEscape: view.type === 'grid' });
  // No manual fetch on mount: useProfileSwitcher's useQuery loads (and caches)
  // the roster automatically, and the button prefetches it — so the grid is
  // usually already populated when this opens. `load` is still used to refresh
  // after an avatar upload.

  const myParentId = betterAuthSession?.user?.id ?? null;
  // Editing photos is parent-only (the upload endpoints require a parent
  // session). A child can switch profiles but won't see the pencils.
  const isParent = !!betterAuthSession?.user;

  const handleParentClick = (parent: ProfileParent) => {
    if (parent.id === myParentId) {
      if (currentParentId === myParentId) {
        setView({ type: 'uploadSelf' }); // already me → edit my photo
      } else {
        // I'm viewing as a child — drop the child token and return to myself.
        window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
        window.location.assign('/');
      }
    } else {
      setView({ type: 'parentPassword', parent });
    }
  };

  const handleChildSwitch = async (child: ProfileChild) => {
    const ok = await switchToChild(child.id);
    if (ok) onClose();
  };

  const myProfile = profiles?.parents.find(p => p.id === myParentId) ?? null;

  // Accesos rápidos que antes vivían en el menú hamburguesa de MVPView —
  // ahora cuelgan del switcher como botones, no como perfiles: cierran el
  // overlay y navegan, sin cambiar de identidad.
  const quickLinks = [
    { to: '/timeline', label: 'Ver Ruta', emoji: '🗺️', icon: MapIcon, color: 'bg-purple-500 hover:bg-purple-600' },
    { to: '/calendario', label: 'Calendario', emoji: '📅', icon: Calendar, color: 'bg-blue-500 hover:bg-blue-600' },
    { to: '/incidentes', label: 'Incidentes', emoji: '⚠️', icon: AlertTriangle, color: 'bg-red-500 hover:bg-red-600' },
  ] as const;

  return createPortal(
    <motion.div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Elegir perfil"
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-modal-top flex items-center justify-center p-4 bg-gradient-to-br from-purple-900/95 via-indigo-900/95 to-slate-900/95 backdrop-blur-md font-display"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-5 right-5 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
        aria-label="Cerrar"
      >
        <X size={22} className="text-white" />
      </button>

      <AnimatePresence mode="wait">
        {view.type === 'grid' && (
          <motion.div
            key="grid"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="w-full max-w-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-white text-2xl sm:text-3xl font-black text-center mb-8 drop-shadow">
              ¿Quién eres? 🌟
            </h2>

            {loading && <p className="text-center text-white/70">⏳ Cargando perfiles...</p>}
            {error && (
              <p className="text-center text-red-200 bg-red-500/20 rounded-xl py-2 px-4 max-w-sm mx-auto">
                {error}
              </p>
            )}

            {profiles && (
              <div className="flex flex-wrap justify-center gap-6">
                {profiles.children.map(child => (
                  <ProfileTile
                    key={`child-${child.id}`}
                    name={child.name}
                    avatarUrl={child.avatarUrl}
                    avatarEmoji={child.avatarEmoji || '🧒'}
                    kind="child"
                    isCurrent={currentChildId === child.id}
                    isBusy={switchingId === child.id}
                    onClick={() => void handleChildSwitch(child)}
                    onEdit={isParent ? () => setView({ type: 'uploadChild', child }) : undefined}
                  />
                ))}

                {profiles.parents.map(parent => (
                  <ProfileTile
                    key={`parent-${parent.id}`}
                    name={parent.name}
                    avatarUrl={parent.image}
                    kind="parent"
                    isCurrent={currentParentId === parent.id}
                    onClick={() => handleParentClick(parent)}
                    onEdit={parent.id === myParentId
                      ? () => setView({ type: 'uploadSelf' })
                      : undefined}
                  />
                ))}

                {/* Hardcoded "profile" that jumps into the supermercado module
                    instead of switching identity — a shortcut styled like a
                    profile tile. */}
                <ProfileTile
                  key="special-supermercado"
                  name="Supermercado"
                  avatarEmoji="🛒"
                  kind="special"
                  onClick={() => { navigate('/supermercado'); onClose(); }}
                />
              </div>
            )}

            {/* Accesos rápidos — no son perfiles, solo navegan */}
            <div className="flex flex-wrap justify-center gap-3 mt-10">
              {quickLinks.map(link => (
                <motion.button
                  key={link.to}
                  type="button"
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => { navigate(link.to); onClose(); }}
                  className={`flex items-center gap-2 px-5 py-3 rounded-2xl text-white font-bold shadow-lg transition-colors ${link.color}`}
                >
                  <link.icon size={18} className="flex-shrink-0" />
                  <span>{link.label} {link.emoji}</span>
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}

        {view.type === 'parentPassword' && (
          <ParentPasswordPrompt
            key="parent-pw"
            parent={view.parent}
            onBack={() => setView({ type: 'grid' })}
          />
        )}

        {view.type === 'uploadChild' && (
          <AvatarUploadModal
            key="upload-child"
            title={`Foto de ${view.child.name}`}
            currentUrl={view.child.avatarUrl}
            fallbackEmoji={view.child.avatarEmoji || '🧒'}
            onUpload={(file) => ProfileRepository.uploadChildAvatar(view.child.id, file).then(r => r.avatarUrl)}
            onClose={() => setView({ type: 'grid' })}
            onUploaded={async () => { await load(); setView({ type: 'grid' }); }}
          />
        )}

        {view.type === 'uploadSelf' && (
          <AvatarUploadModal
            key="upload-self"
            title="Tu foto"
            currentUrl={myProfile?.image}
            onUpload={(file) => ProfileRepository.uploadMyAvatar(file).then(r => r.image)}
            onClose={() => setView({ type: 'grid' })}
            onUploaded={async () => {
              // Refresh the grid and the better-auth session so the new image
              // shows in the button too.
              await Promise.all([load(), authClient.getSession()]);
              setView({ type: 'grid' });
            }}
          />
        )}
      </AnimatePresence>
    </motion.div>,
    document.body
  );
}

export default ProfileSwitcherOverlay;
