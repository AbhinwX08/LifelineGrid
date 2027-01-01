/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_APP_MODE?: string;
  readonly VITE_DEFAULT_CITY_CODE?: string;
  readonly VITE_SHOW_DEMO_CREDENTIALS?: string;
  readonly VITE_DEMO_DISPLAY_PASSWORD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
