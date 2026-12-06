import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../services/apiFetch';

export interface OnboardingStatus {
  hasChild: boolean;
  hasKidPin: boolean;
  hasParentPin: boolean;
  hasTasks: boolean;
  hasRewards: boolean;
  complete: boolean;
  childId: number | null;
  childName: string | null;
  childEmoji: string | null;
}

export interface OnboardingTemplate {
  id: string;
  name: string;
  description: string;
  tasks: number;
  rewards: number;
}

export interface CreatedChild {
  id: number;
  name: string;
  avatarEmoji: string;
  template: string;
  seeded: { tasks: number; rewards: number };
}

export const onboardingKeys = {
  status: ['family', 'onboarding-status'] as const,
  templates: ['family', 'onboarding-templates'] as const,
};

export function useOnboardingStatus(enabled = true) {
  return useQuery({
    queryKey: onboardingKeys.status,
    queryFn: () => apiFetch<OnboardingStatus>('/api/family/onboarding-status'),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

export function useOnboardingTemplates() {
  return useQuery({
    queryKey: onboardingKeys.templates,
    queryFn: () => apiFetch<OnboardingTemplate[]>('/api/family/onboarding-templates'),
    staleTime: Infinity,
  });
}

export function useCreateChild() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; avatarEmoji: string; template: string }) =>
      apiFetch<CreatedChild>('/api/family/children', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: onboardingKeys.status });
      void qc.invalidateQueries({ queryKey: ['tasks'] });
      void qc.invalidateQueries({ queryKey: ['rewards'] });
      void qc.invalidateQueries({ queryKey: ['categories'] });
    },
  });
}

export function useSetProfilePin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ childId, ...body }: { childId: number; role: 'child' | 'parent'; pin: string }) =>
      apiFetch<{ userId: number }>(`/api/family/children/${childId}/profiles`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: onboardingKeys.status }); },
  });
}
