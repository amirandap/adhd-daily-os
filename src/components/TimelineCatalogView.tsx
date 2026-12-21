import { useEffect, useMemo, useState } from 'react';
import type { FC } from 'react';
import { motion } from 'framer-motion';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { isEmbedSession } from '../services/embedSession';
import { timelineRoutes } from '../services/embedScope';
import { useChildBase } from '../context/ChildBaseContext';
import { ArrowLeft } from 'lucide-react';
import { RewardTile, type RewardTileState, type RewardTileTone, type TileItem } from './mvp/RewardTile';
import { CoinToken, DoneBadge } from './CoinToken';
import { PurchaseToast } from './PurchaseToast';
import type { ActiveUndo } from '../utils/purchaseUndo';
import { Celebration } from './Celebration';
import { DifficultyFeedbackModal } from './DifficultyFeedbackModal';
import { useRewards } from '../hooks/queries/useRewards';
import { useUserStats } from '../hooks/queries/useUserStats';
import { useRedeemFlow } from '../hooks/mvp/useRedeemFlow';
import { useTaskContext } from '../state/tasks';
import { useIncentiveCategories, useRewardCategories } from '../hooks/reactQuery';
import { useRoutine } from '../hooks/queries/useRoutine';
import { useNow } from '../hooks/useNow';
import { describeRedeemError } from '../hooks/mvp/usePurchaseFlow';
import { ApiError } from '../core/services/api.service';
import { TaskActivationService } from '../services/task-activation.service';
import { soundPlayer } from '../utils/sounds';
import { getTaskCompletionPhrase, type MotivationalPhrase } from '../utils/motivationalPhrases';
import { rewardAvailability } from '../utils/rewardAvailability';
import { Logger } from '../utils/logger';
import './TimelineView.css';

const ENTER_EASE = [0.23, 1, 0.32, 1] as const;
const TIMELINE_DEFAULT_HEIGHT = 580;
const MESSAGE_MS = 3500;
const ALL = 'all';

type CatalogMode = 'shop' | 'incentive';

interface CatalogItem {
  id: string;
  tile: TileItem;
  categoryId: string;
  categoryEmoji: string;
  /** Solo incentivos: estado forzado (disponible, bloqueada por hora o hecha). */
  state?: RewardTileState;
  canSelect: boolean;
  confirmText: string;
}

interface RowMessage {
  itemId: string;
  tone: 'ok' | 'error';
  text: string;
}

const MODE_COPY: Record<CatalogMode, { tone: RewardTileTone; title: string; icon: string; empty: string; back: string }> = {
  shop: { tone: 'shop', title: 'Tienda', icon: '🏪', empty: 'No hay premios en esta tienda.', back: 'Volver a la ruta' },
  incentive: { tone: 'incentive', title: 'Incentivos', icon: '⭐', empty: 'No hay tareas de incentivo en esta categoría hoy.', back: 'Volver a la ruta' },
};

const toHHMM = (date: Date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

/**
 * Visor con el formato del timeline para elegir entre fichas: la tienda de premios y los incentivos usan la
 * MISMA vista y la MISMA ficha (RewardTile); cambian los colores (azules/tipo de premio vs. ámbar) y el valor
 * (precio vs. «+monedas que ganas»). Mismo alto delimitado, carril de 25rem, tema y ?embed=1 que el timeline.
 */
const TimelineCatalogView: FC<{ mode: CatalogMode }> = ({ mode }) => {
  const copy = MODE_COPY[mode];
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // Sesión embed (iframe de HA con token): se queda bajo /embed/ y ocupa todo el alto del iframe salvo ?height.
  const inEmbedSession = isEmbedSession();
  const routes = timelineRoutes(inEmbedSession, useChildBase());
  const isEmbed = inEmbedSession || searchParams.get('embed') === '1';
  const heightParam = Number(searchParams.get('height'));
  const height = heightParam || (inEmbedSession ? '100dvh' : TIMELINE_DEFAULT_HEIGHT);
  const catParam = searchParams.get('cat');
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const nowHHMM = toHHMM(useNow());

  const { data: rewards = [], isLoading: rewardsLoadingList } = useRewards();
  const { data: userStats = null, isLoading: statsLoading } = useUserStats();
  const rewardsLoading = rewardsLoadingList || statsLoading;
  const { redeemReward } = useRedeemFlow();
  const { state: taskState, completeTask } = useTaskContext();
  const { data: rewardCategories = [] } = useRewardCategories();
  const { data: incentiveCategories = [] } = useIncentiveCategories();
  const { data: routine } = useRoutine();
  const coins = userStats?.availableCoins ?? 0;

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<RowMessage | null>(null);
  const [toastReward, setToastReward] = useState<{ name: string; emoji: string; undo?: ActiveUndo | null } | null>(null);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(null);
  const [blockedReward, setBlockedReward] = useState<{ rewardId: string; tasks: Array<{ taskId: string; taskName: string }> } | null>(null);
  const [celebration, setCelebration] = useState<MotivationalPhrase | null>(null);

  useEffect(() => {
    if (!isEmbed) return;
    document.documentElement.classList.add('tl-embed-page');
    return () => document.documentElement.classList.remove('tl-embed-page');
  }, [isEmbed]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), MESSAGE_MS);
    return () => clearTimeout(timer);
  }, [message]);

  const categories = mode === 'shop' ? rewardCategories : incentiveCategories;
  const loading = mode === 'shop' ? rewardsLoading : taskState.loading;

  // ¿Está abierto ahora el bloque de incentivos desde el que se llegó? (sin horario en la URL = siempre)
  const windowOpen = !from || !to || (nowHHMM >= from && nowHHMM <= to);

  const items = useMemo<CatalogItem[]>(() => {
    if (mode === 'shop') {
      return rewards.map(reward => ({
        id: reward.id,
        tile: reward,
        categoryId: reward.timeSlotId ?? '',
        categoryEmoji: categories.find(category => category.id === reward.timeSlotId)?.emoji ?? '🎁',
        canSelect: rewardAvailability(reward, coins).affordable,
        confirmText: `¿Canjear ${reward.name}?`,
      }));
    }
    return taskState.tasks
      .filter(task => task.taskTypeId === 'incentivos' && !!task.timeSlotId && TaskActivationService.isTaskActiveToday(task))
      .map(task => {
        const done = !!taskState.todayProgress[task.id]?.completed;
        const state: RewardTileState = done ? 'done' : windowOpen ? 'available' : 'locked';
        return {
          id: task.id,
          tile: { id: task.id, name: task.name, emoji: task.emoji, cost: task.coins ?? 0 },
          categoryId: task.timeSlotId ?? '',
          categoryEmoji: categories.find(category => category.id === task.timeSlotId)?.emoji ?? '⭐',
          state,
          canSelect: state === 'available',
          confirmText: `¿Hiciste ${task.name}?`,
        };
      });
  }, [mode, rewards, coins, categories, taskState.tasks, taskState.todayProgress, windowOpen]);

  // Qué categorías se ven: las de la URL, o las del bloque abierto ahora, o todas (tiempo libre)
  const openNowCategories = useMemo(() => {
    const day = ((new Date().getDay() + 6) % 7) + 1;
    return (routine?.schedule?.blocks ?? [])
      .filter(block => block.kind === mode && block.daysOfWeek.includes(day) && nowHHMM >= block.startTime && nowHHMM <= block.endTime)
      .flatMap(block => block.categoryIds ?? []);
  }, [routine, mode, nowHHMM]);

  const explicit = useMemo(() => (catParam && catParam !== ALL ? catParam.split(',').filter(Boolean) : []), [catParam]);
  const activeCategories = useMemo(
    () => (catParam === ALL ? [] : explicit.length > 0 ? explicit : openNowCategories),
    [catParam, explicit, openNowCategories],
  );
  const activeChip = catParam === ALL ? ALL : explicit.length === 1 ? explicit[0] : explicit.length > 1 || openNowCategories.length > 0 ? 'now' : ALL;

  const orderedCategories = useMemo(() => [...categories].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0)), [categories]);
  const chips = useMemo(
    () => orderedCategories.filter(category => items.some(item => item.categoryId === category.id)),
    [orderedCategories, items],
  );

  const tiles = useMemo(() => {
    const shown = activeCategories.length > 0 ? items.filter(item => activeCategories.includes(item.categoryId)) : items;
    // Primero lo disponible (de menor a mayor valor), después lo bloqueado y al final lo hecho
    const rank = (item: CatalogItem) => (item.state === 'done' ? 2 : item.canSelect ? 0 : 1);
    return [...shown].sort((a, b) => rank(a) - rank(b) || a.tile.cost - b.tile.cost);
  }, [items, activeCategories]);

  // Si se ven varias categorías (Todas / Ahora con varias), se agrupan bajo su encabezado; con una sola no hace falta
  const groups = useMemo(() => {
    const order = new Map(orderedCategories.map((category, index) => [category.id, index]));
    const byCategory = new Map<string, CatalogItem[]>();
    for (const item of tiles) byCategory.set(item.categoryId, [...(byCategory.get(item.categoryId) ?? []), item]);
    return [...byCategory.entries()]
      .sort(([a], [b]) => (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER))
      .map(([id, groupItems]) => {
        const category = orderedCategories.find(item => item.id === id);
        return { id, label: category ? `${category.emoji} ${category.name}` : '🎁 Otros', items: groupItems };
      });
  }, [tiles, orderedCategories]);

  const setScope = (cat: string | null) => {
    const params = new URLSearchParams(searchParams);
    if (cat === null) params.delete('cat');
    else params.set('cat', cat);
    setSearchParams(params, { replace: true });
  };

  const back = () => {
    const params = new URLSearchParams();
    if (isEmbed) params.set('embed', '1');
    const heightQuery = searchParams.get('height');
    if (heightQuery) params.set('height', heightQuery);
    // rows/fit/pad solo existen en el timeline: volver a la ruta conserva su ajuste al iframe.
    for (const key of ['rows', 'fit', 'pad']) {
      const value = searchParams.get(key);
      if (value) params.set(key, value);
    }
    const query = params.toString();
    navigate(`${routes.timeline}${query ? `?${query}` : ''}`);
  };

  const redeem = async (item: CatalogItem) => {
    setBusyId(item.id);
    setMessage(null);
    setBlockedReward(null);
    try {
      const outcome = await redeemReward(item.id);
      if (outcome) {
        soundPlayer.playPurchase();
        setToastReward({ name: item.tile.name, emoji: item.tile.emoji || '🎁', undo: outcome.undo });
        setMessage({ itemId: item.id, tone: 'ok', text: '¡Canjeado!' });
      }
    } catch (error) {
      Logger.error('Error redeeming reward:', error);
      const details = error instanceof ApiError ? error.details : null;
      const nested = details?.details && typeof details.details === 'object'
        ? details.details as Record<string, unknown> : null;
      const missing = details?.missing ?? nested?.missing;
      if (error instanceof ApiError && error.code?.toUpperCase() === 'REWARD_PREREQUISITES_NOT_MET' && Array.isArray(missing)) {
        const tasks = missing.filter((entry): entry is { taskId: string; taskName: string } =>
          !!entry && typeof entry === 'object' && typeof entry.taskId === 'string' && typeof entry.taskName === 'string');
        if (tasks.length) {
          setBlockedReward({ rewardId: item.id, tasks });
          return;
        }
      }
      setMessage({ itemId: item.id, tone: 'error', text: describeRedeemError(error) });
    } finally {
      setBusyId(null);
    }
  };

  const confirm = (item: CatalogItem) => {
    setConfirmId(null);
    if (mode === 'shop') void redeem(item);
    else setPendingTaskId(item.id); // las tareas piden primero el «¿cómo te fue?»
  };

  const finishTask = async (feedback: 'angry' | 'neutral' | 'happy') => {
    const taskId = pendingTaskId;
    setPendingTaskId(null);
    if (!taskId) return;
    setBusyId(taskId);
    try {
      await completeTask(taskId, feedback);
      setBlockedReward(current => current ? { ...current, tasks: current.tasks.filter(task => task.taskId !== taskId) } : null);
      soundPlayer.playTaskComplete();
      setCelebration(getTaskCompletionPhrase());
    } catch (error) {
      Logger.error('❌ Error completing task:', error);
      setMessage({ itemId: taskId, tone: 'error', text: 'No se pudo completar. Inténtalo otra vez.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      style={{ height, maxHeight: '100dvh' }}
      className={`timeline-root ${isEmbed ? 'timeline-embed' : ''} bg-gradient-to-br from-blue-50 via-purple-50 to-pink-50 flex flex-col overflow-hidden`}
    >
      <header className="mx-auto flex w-full max-w-[26rem] items-center justify-between gap-2 px-3 pb-1 pt-3">
        <button type="button" onClick={back} className="tl-balance flex items-center gap-1.5 rounded-full px-3 py-1.5 shadow-md" aria-label={copy.back}>
          <ArrowLeft size={20} aria-hidden="true" />
          <span className="text-base font-extrabold">Ruta</span>
        </button>
        <h1 className="tl-title text-lg font-extrabold text-gray-800"><span aria-hidden="true">{copy.icon}</span> {copy.title}</h1>
        <div className="tl-balance flex items-center gap-1.5 rounded-full px-3 py-1.5 shadow-md" role="status" aria-label={`${coins} monedas`}>
          <CoinToken size={24} />
          <span className="text-xl font-extrabold tabular-nums">{coins}</span>
        </div>
      </header>

      {/* Selector de categoría: cada una es «una tienda» (o un grupo de incentivos) distinta */}
      <nav aria-label="Categorías" className="mx-auto flex w-full max-w-[26rem] gap-1.5 overflow-x-auto px-3 pb-1.5 pt-0.5">
        {openNowCategories.length > 0 && (
          <button type="button" onClick={() => setScope(null)} aria-pressed={activeChip === 'now'} className={`tl-balance shrink-0 rounded-full px-3 py-1 text-sm font-bold shadow-sm ${activeChip === 'now' ? 'ring-2 ring-amber-400' : ''}`}>
            Ahora
          </button>
        )}
        <button type="button" onClick={() => setScope(ALL)} aria-pressed={activeChip === ALL} className={`tl-balance shrink-0 rounded-full px-3 py-1 text-sm font-bold shadow-sm ${activeChip === ALL ? 'ring-2 ring-amber-400' : ''}`}>
          Todas
        </button>
        {chips.map(category => (
          <button key={category.id} type="button" onClick={() => setScope(category.id)} aria-pressed={activeChip === category.id} className={`tl-balance shrink-0 rounded-full px-3 py-1 text-sm font-bold shadow-sm ${activeChip === category.id ? 'ring-2 ring-amber-400' : ''}`}>
            {category.emoji} {category.name}
          </button>
        ))}
      </nav>

      <div className="smooth-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3 pt-1" style={{ overscrollBehavior: 'contain' }}>
        {loading && <p className="tl-empty py-10 text-center text-gray-500" role="status">Cargando…</p>}
        {!loading && tiles.length === 0 && <p className="tl-empty py-10 text-center text-gray-500">{copy.empty}</p>}

        {/* Cuadrícula de ancho fijo (el carril del timeline, 25rem) y fichas de alto fijo; si no caben todas, se hace scroll */}
        {groups.map((group, groupIndex) => {
          const offset = groups.slice(0, groupIndex).reduce((sum, previous) => sum + previous.items.length, 0);
          return (
            <section key={group.id} aria-label={group.label} className="mb-2">
              {groups.length > 1 && (
                <h2 className="tl-meta mx-auto mb-1.5 mt-1 w-full max-w-[25rem] text-xs font-bold uppercase tracking-wide text-gray-500">{group.label}</h2>
              )}
              <ul className="mx-auto grid w-full max-w-[25rem] auto-rows-[7.25rem] grid-cols-[repeat(auto-fill,minmax(5.75rem,1fr))] content-start gap-2">
                {group.items.map((item, itemIndex) => {
                  const index = offset + itemIndex;
                  const canSelect = item.canSelect && busyId === null;
                  const confirming = confirmId === item.id;
                  const rowMessage = message?.itemId === item.id ? message : null;
                  const missingTasks = blockedReward?.rewardId === item.id ? blockedReward.tasks : [];
                  return (
                  <motion.li
                    key={item.id}
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: Math.min(index, 10) * 0.02, duration: 0.25, ease: ENTER_EASE }}
                    className="relative"
                  >
                    <RewardTile
                      reward={item.tile}
                      balance={coins}
                      tone={copy.tone}
                      state={item.state}
                      size="grid"
                      categoryEmoji={item.categoryEmoji}
                      onSelect={canSelect ? () => setConfirmId(item.id) : undefined}
                    />
                    {(confirming || rowMessage || missingTasks.length > 0) && (
                      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-gray-900/85 p-2 text-center backdrop-blur-sm">
                        {confirming ? (
                          <>
                            <p className="text-xs font-bold leading-tight text-white">{item.confirmText}</p>
                            <div className="flex w-full gap-1.5">
                              <button type="button" onClick={() => confirm(item)} className="start-button-gradient min-h-9 flex-1 rounded-xl text-sm font-black text-white shadow-md">Sí</button>
                              <button type="button" onClick={() => setConfirmId(null)} className="min-h-9 flex-1 rounded-xl bg-gray-200 text-sm font-bold text-gray-700">No</button>
                            </div>
                          </>
                        ) : missingTasks.length > 0 ? (
                          <div className="flex max-h-full w-full flex-col gap-1 overflow-y-auto">
                            {missingTasks.map(task => (
                              <button key={task.taskId} type="button" disabled={busyId !== null}
                                onClick={() => setPendingTaskId(task.taskId)}
                                className="min-h-8 rounded-lg bg-amber-300 px-1 text-[11px] font-bold leading-tight text-gray-900">
                                ✓ {task.taskName}
                              </button>
                            ))}
                            <button type="button" onClick={() => setBlockedReward(null)} className="text-[10px] font-semibold text-white underline">Cerrar</button>
                          </div>
                        ) : rowMessage ? (
                          <p role="status" className={`text-xs font-bold leading-tight ${rowMessage.tone === 'error' ? 'text-red-300' : 'text-emerald-300'}`}>
                            {rowMessage.tone === 'ok' && <DoneBadge size={28} className="mb-1" />}
                            <span className="block">{rowMessage.text}</span>
                          </p>
                        ) : null}
                      </div>
                    )}
                  </motion.li>

                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <PurchaseToast isVisible={toastReward !== null} reward={toastReward} onComplete={() => setToastReward(null)} />
      <Celebration isVisible={celebration !== null} onComplete={() => setCelebration(null)} customPhrase={celebration ?? undefined} />
      <DifficultyFeedbackModal
        isOpen={pendingTaskId !== null}
        taskId={pendingTaskId}
        onFeedbackSelect={feedback => void finishTask(feedback)}
        onCancel={() => setPendingTaskId(null)}
      />
    </div>
  );
};

export const TimelineShopView: FC = () => <TimelineCatalogView mode="shop" />;
export const TimelineIncentivesView: FC = () => <TimelineCatalogView mode="incentive" />;
