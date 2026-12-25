/**
 * Public client-side environment configuration.
 * Only VITE_* variables are exposed by Vite. Never store secrets here.
 */
export const clientEnv = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1').replace(
    /\/+$/,
    ''
  ),
  appMode: import.meta.env.VITE_APP_MODE || 'prototype',
  defaultCityCode: import.meta.env.VITE_DEFAULT_CITY_CODE || 'demo-metro',
} as const;
