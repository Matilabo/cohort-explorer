/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_STATIC?: string;
  readonly VITE_USE_MOCKS?: string;
  readonly VITE_GRAPHQL_URL?: string;
  readonly VITE_GDC_URL?: string;
}
