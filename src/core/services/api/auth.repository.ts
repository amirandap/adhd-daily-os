import type { AuthUser, LoginResponse, IncidentReport } from '../../../models';
import { ApiClient } from './client';

interface RawAuthUser {
  id: number;
  name: string;
  role: 'child' | 'parent';
  avatar_emoji: string;
  avatar_url: string | null;
  child_id: number | null;
}

export const AuthRepository = {
  // GET /api/child-auth/users responds with the raw DB row shape
  // (avatar_emoji, child_id) — map it to AuthUser's camelCase here so every
  // caller gets the same shape login() already returns.
  getUsers: async (familySlug?: string): Promise<AuthUser[]> => {
    const qs = familySlug ? `?familySlug=${encodeURIComponent(familySlug)}` : '';
    const rows = await ApiClient.get<RawAuthUser[]>(`/api/child-auth/users${qs}`);
    return rows.map(row => ({
      id: row.id,
      name: row.name,
      role: row.role,
      avatarEmoji: row.avatar_emoji,
      avatarUrl: row.avatar_url,
      childId: row.child_id,
    }));
  },
  login: async (userId: number, pin: string): Promise<LoginResponse> => {
    return ApiClient.post<LoginResponse, { userId: number; pin: string }>('/api/child-auth/login', { userId, pin });
  },
};

// Parent-only management of child PIN access (gestión desde el panel de papá).
// All endpoints require a better-auth parent session (cookie, same-origin).
export interface ManagedChild {
  id: number;
  name: string;
  avatarEmoji: string;
  avatarUrl: string | null;
  childId: number | null;
  active: boolean;
  hasPin: boolean;
}

export interface ChildSession {
  id: string;
  userId: number;
  childName: string;
  avatarEmoji: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
}

export const AuthManageRepository = {
  getChildren: async (): Promise<ManagedChild[]> => {
    return ApiClient.get<ManagedChild[]>('/api/child-auth/manage/children');
  },
  changePin: async (userId: number, pin: string): Promise<{ message: string; revokedSessions: number }> => {
    return ApiClient.put<{ message: string; revokedSessions: number }, { pin: string }>(
      `/api/child-auth/manage/children/${userId}/pin`,
      { pin }
    );
  },
  getSessions: async (): Promise<ChildSession[]> => {
    return ApiClient.get<ChildSession[]>('/api/child-auth/manage/sessions');
  },
  revokeSession: async (id: string): Promise<{ message: string }> => {
    return ApiClient.delete<{ message: string }>(`/api/child-auth/manage/sessions/${id}`);
  },
  revokeAllSessions: async (): Promise<{ message: string; revokedSessions: number }> => {
    return ApiClient.delete<{ message: string; revokedSessions: number }>('/api/child-auth/manage/sessions');
  },
};

// ─── Profile switcher (Netflix-style) ──────────────────────────────────────
// Parent-only. Every endpoint requires a better-auth parent session (cookie),
// enforced server-side by requireParentOrg.

export interface ProfileChild {
  id: number;
  name: string;
  avatarEmoji: string;
  avatarUrl: string | null;
}

export interface ProfileParent {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

export interface ProfilesResponse {
  children: ProfileChild[];
  parents: ProfileParent[];
}

export const ProfileRepository = {
  /** List active children + parent members of the current org for the switcher. */
  getProfiles: async (): Promise<ProfilesResponse> => {
    return ApiClient.get<ProfilesResponse>('/api/profiles');
  },
  /** Mint a child session for the parent WITHOUT a PIN prompt. */
  switchToChild: async (userId: number): Promise<LoginResponse> => {
    return ApiClient.post<LoginResponse, Record<string, never>>(
      `/api/profiles/switch/child/${userId}`,
      {}
    );
  },
  /** Upload/replace a child's photo (parent managing the child). */
  uploadChildAvatar: async (userId: number, file: File): Promise<{ avatarUrl: string }> => {
    const form = new FormData();
    form.append('avatar', file);
    return ApiClient.postForm<{ avatarUrl: string }>(`/api/profiles/child/${userId}/avatar`, form);
  },
  /** Upload/replace the current parent's own photo (better-auth user.image). */
  uploadMyAvatar: async (file: File): Promise<{ image: string }> => {
    const form = new FormData();
    form.append('avatar', file);
    return ApiClient.postForm<{ image: string }>('/api/profiles/me/avatar', form);
  },
};

// Registro de incidentes — behavioral incident log (child-scoped)
export const IncidentRepository = {
  getAll: async (): Promise<Array<IncidentReport & { id: string }>> => {
    return ApiClient.get<Array<IncidentReport & { id: string }>>('/api/incidentes');
  },
  create: async (report: IncidentReport): Promise<{ id: string; message: string }> => {
    return ApiClient.post<{ id: string; message: string }, IncidentReport>('/api/incidentes', report);
  },
};
