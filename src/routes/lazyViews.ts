import { lazy } from 'react';

// Dynamic imports para code-splitting.
// MVPView es la vista de Chichi (el caso de uso dominante): se arranca su
// descarga al evaluar este módulo, no cuando el auth resuelve, para que el
// chunk baje en paralelo con la request de sesión y no en una segunda ola.
const mvpViewChunk = import('../components/MVPView').then(m => ({ default: m.MVPView }));
export const MVPView = lazy(() => mvpViewChunk);
export const TimelineView = lazy(() => import('../components/TimelineView').then(m => ({ default: m.TimelineView })));
export const TimelineShopView = lazy(() => import('../components/TimelineCatalogView').then(m => ({ default: m.TimelineShopView })));
export const TimelineIncentivesView = lazy(() => import('../components/TimelineCatalogView').then(m => ({ default: m.TimelineIncentivesView })));
export const NotFoundView = lazy(() => import('../components/NotFoundView').then(m => ({ default: m.NotFoundView })));
