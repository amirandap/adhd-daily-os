import { createAuthClient } from 'better-auth/react';
import { organizationClient, adminClient } from 'better-auth/client/plugins';
import { environment } from '../config/environment';

export const authClient = createAuthClient({
  baseURL: environment.apiUrl,
  plugins: [
    organizationClient(),
    adminClient(),
  ],
});

export const {
  signIn,
  signUp,
  signOut,
  useSession,
  organization,
} = authClient;
