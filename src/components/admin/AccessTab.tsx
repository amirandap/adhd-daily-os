import { useState, useEffect, useCallback } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  AuthManageRepository,
  ProfileRepository,
  type ManagedChild,
  type ChildSession,
} from '../../core/services/api.service';
import { AvatarUploadModal } from '../profile-switcher';
import { Logger } from '../../utils/logger';
import { useConfirmDialog } from '../../hooks/useConfirmDialog';
import { formatClock12h } from '../../utils/timeHelpers';

const PIN_LENGTH = 4;

/**
 * Parent panel tab: change a child's PIN and see/close active PIN sessions.
 * Kept in its own file (not inlined into AdminPanel.tsx, already a 1600-line
 * god file) so this feature stays cohesive and testable on its own.
 */
export function AccessTab() {
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [children, setChildren] = useState<ManagedChild[]>([]);
  const [sessions, setSessions] = useState<ChildSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // PIN editing state, keyed by child user id
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [newPin, setNewPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);
  const [pinFeedback, setPinFeedback] = useState('');

  // Photo editing: which child's avatar upload modal is open
  const [photoChild, setPhotoChild] = useState<ManagedChild | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [kids, sess] = await Promise.all([
        AuthManageRepository.getChildren(),
        AuthManageRepository.getSessions(),
      ]);
      setChildren(kids);
      setSessions(sess);
    } catch (err) {
      Logger.error('Failed to load access management data', err);
      setError('No se pudo cargar. ¿Iniciaste sesión como papá/mamá?');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const startEdit = (userId: number) => {
    setEditingUserId(userId);
    setNewPin('');
    setPinFeedback('');
  };

  const savePin = async (userId: number) => {
    if (newPin.length !== PIN_LENGTH) return;
    setSavingPin(true);
    setPinFeedback('');
    try {
      const res = await AuthManageRepository.changePin(userId, newPin);
      setPinFeedback(
        res.revokedSessions > 0
          ? `✅ PIN actualizado. Se cerraron ${res.revokedSessions} sesión(es).`
          : '✅ PIN actualizado.'
      );
      setEditingUserId(null);
      setNewPin('');
      await load();
    } catch (err) {
      Logger.error('Failed to change PIN', err);
      setPinFeedback(err instanceof Error ? `❌ ${err.message}` : '❌ No se pudo cambiar el PIN');
    } finally {
      setSavingPin(false);
    }
  };

  const revokeOne = async (id: string) => {
    try {
      await AuthManageRepository.revokeSession(id);
      setSessions(prev => prev.filter(s => s.id !== id));
    } catch (err) {
      Logger.error('Failed to revoke session', err);
      setError('No se pudo cerrar la sesión');
    }
  };

  const revokeAll = async () => {
    const ok = await confirm({
      title: '¿Cerrar todas las sesiones?',
      message: 'Los niños tendrán que volver a entrar con su PIN.',
      confirmLabel: 'Sí, cerrar todas las sesiones',
      destructive: true,
    });
    if (!ok) return;
    try {
      await AuthManageRepository.revokeAllSessions();
      setSessions([]);
    } catch (err) {
      Logger.error('Failed to revoke all sessions', err);
      setError('No se pudieron cerrar las sesiones');
    }
  };

  const fmt = (iso: string) => {
    try {
      const date = new Date(iso);
      return `${date.toLocaleDateString('es-DO', { day: '2-digit', month: 'short' })} ${formatClock12h(date)}`;
    } catch {
      return iso;
    }
  };

  if (loading) {
    return <div role="status" aria-live="polite" className="text-center text-gray-400 py-12 text-lg">⏳ Cargando...</div>;
  }

  if (error) {
    return (
      <div role="alert" className="bg-red-50 text-red-600 rounded-xl py-3 px-4 text-sm">
        ⚠️ {error}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {confirmDialog}
      {/* ─── PIN per child ─────────────────────────────────────────── */}
      <section>
        <h3 className="text-lg font-bold text-gray-800 mb-1">🔑 PIN de acceso</h3>
        <p className="text-sm text-gray-500 mb-4">
          Cambia el PIN de 4 dígitos que usa cada niño para entrar. Al cambiarlo, sus sesiones abiertas se cierran.
        </p>

        <div className="space-y-3">
          {children.length === 0 && (
            <p className="text-sm text-gray-400">No hay niños configurados en esta familia.</p>
          )}
          {children.map(child => (
            <div key={child.id} className="bg-white border border-gray-200 rounded-2xl p-4">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setPhotoChild(child)}
                  className="w-12 h-12 rounded-2xl overflow-hidden bg-gray-100 flex items-center justify-center flex-shrink-0 hover:ring-2 hover:ring-indigo-300 transition-all"
                  title="Cambiar foto"
                  aria-label={`Cambiar foto de ${child.name}`}
                >
                  {child.avatarUrl ? (
                    <img src={child.avatarUrl} alt={child.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-2xl">{child.avatarEmoji || '🧒'}</span>
                  )}
                </button>
                <div className="flex-1">
                  <div className="font-semibold text-gray-800">{child.name}</div>
                  <div className="text-xs text-gray-400">
                    {child.hasPin ? 'PIN configurado' : 'Sin PIN todavía'}
                    {!child.active && ' · inactivo'}
                  </div>
                </div>
                {editingUserId !== child.id && (
                  <button
                    type="button"
                    onClick={() => startEdit(child.id)}
                    aria-label={`${child.hasPin ? 'Cambiar' : 'Crear'} PIN de ${child.name}`}
                    className="px-4 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-sm font-semibold hover:bg-indigo-100 transition-colors"
                  >
                    {child.hasPin ? 'Cambiar PIN' : 'Crear PIN'}
                  </button>
                )}
              </div>

              {editingUserId === child.id && (
                <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoFocus
                    maxLength={PIN_LENGTH}
                    value={newPin}
                    onChange={e => setNewPin(e.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH))}
                    placeholder="4 dígitos"
                    aria-label={`Nuevo PIN de ${child.name}, 4 dígitos`}
                    className="w-32 border border-gray-200 rounded-xl px-4 py-2 text-lg tracking-widest text-center focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => savePin(child.id)}
                      disabled={newPin.length !== PIN_LENGTH || savingPin}
                      aria-label={`Guardar PIN de ${child.name}`}
                      className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition-colors disabled:opacity-40"
                    >
                      {savingPin ? '⏳' : 'Guardar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setEditingUserId(null); setNewPin(''); }}
                      className="px-4 py-2 rounded-xl bg-gray-100 text-gray-600 text-sm font-semibold hover:bg-gray-200 transition-colors"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        {pinFeedback && <p role="status" aria-live="polite" className="mt-3 text-sm">{pinFeedback}</p>}
      </section>

      {/* ─── Active sessions ───────────────────────────────────────── */}
      <section>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-lg font-bold text-gray-800">📱 Sesiones activas</h3>
          {sessions.length > 0 && (
            <button
              type="button"
              onClick={revokeAll}
              aria-label="Cerrar todas las sesiones activas"
              className="px-3 py-1.5 rounded-xl bg-red-50 text-red-600 text-xs font-semibold hover:bg-red-100 transition-colors"
            >
              Cerrar todas
            </button>
          )}
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Dispositivos donde un niño está conectado con su PIN. Cierra una sesión para desconectar ese dispositivo.
        </p>

        {sessions.length === 0 ? (
          <p className="text-sm text-gray-400">No hay sesiones activas.</p>
        ) : (
          <div className="space-y-3">
            {sessions.map(s => (
              <div key={s.id} className="bg-white border border-gray-200 rounded-2xl p-4 flex items-center gap-3">
                <span className="text-2xl" aria-hidden="true">{s.avatarEmoji || '🧒'}</span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-gray-800">{s.childName}</div>
                  <div className="text-xs text-gray-400 truncate">
                    {s.ipAddress || 'IP desconocida'} · visto {fmt(s.lastSeenAt)}
                  </div>
                  {s.userAgent && (
                    <div className="text-[11px] text-gray-300 truncate">{s.userAgent}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => revokeOne(s.id)}
                  aria-label={`Cerrar sesión de ${s.childName}`}
                  className="px-4 py-2 rounded-xl bg-red-50 text-red-600 text-sm font-semibold hover:bg-red-100 transition-colors flex-shrink-0"
                >
                  Cerrar
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Child photo upload modal */}
      <AnimatePresence>
        {photoChild && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={() => setPhotoChild(null)}
          >
            <AvatarUploadModal
              title={`Foto de ${photoChild.name}`}
              currentUrl={photoChild.avatarUrl}
              fallbackEmoji={photoChild.avatarEmoji || '🧒'}
              onUpload={(file) => ProfileRepository.uploadChildAvatar(photoChild.id, file).then(r => r.avatarUrl)}
              onClose={() => setPhotoChild(null)}
              onUploaded={async () => { setPhotoChild(null); await load(); }}
            />
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default AccessTab;
