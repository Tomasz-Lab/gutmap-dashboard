/** Application version, injected at build time (see vite.config.ts). */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /**
   * Data location (issue #59, ADR 0008). Unset: bundled data under `<base>data/`. Set: a bucket
   * prefix holding `current.json`, e.g. `http://localhost:4566/gutmap-dev/dashboard/`.
   */
  readonly VITE_DATA_URL?: string
}
