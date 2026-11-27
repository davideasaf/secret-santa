import type { Env } from './types';

export interface AppConfig {
  appTitle: string;
  appTitleEs: string;
  organizerName: string | null;
  allowedAccessEmails: string[];
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  appTitle: 'Secret Santa',
  appTitleEs: 'Intercambio Navideño',
  organizerName: null,
  allowedAccessEmails: [],
};

export function getAppConfig(env: Env): AppConfig {
  const appTitle = env.APP_TITLE?.trim() || DEFAULT_APP_CONFIG.appTitle;
  const appTitleEs = env.APP_TITLE_ES?.trim() || DEFAULT_APP_CONFIG.appTitleEs;
  const organizerName = env.ORGANIZER_NAME?.trim() || null;
  const allowedAccessEmails = (env.CF_ACCESS_ALLOWED_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  return {
    appTitle,
    appTitleEs,
    organizerName,
    allowedAccessEmails,
  };
}
