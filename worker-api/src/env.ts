/** Cloudflare bindings and secrets available to each Worker invocation. */
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Public Firebase project identifier; configure as a Wrangler variable. */
  FIREBASE_PROJECT_ID: string;
}
