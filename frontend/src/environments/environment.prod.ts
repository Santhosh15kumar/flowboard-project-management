// Replace this value with the deployed backend's API base URL before deployment.
// Production builds fail at runtime while this placeholder remains configured.
export const environment = {
  production: true,
  apiBaseUrl: '__SET_PRODUCTION_API_URL__',
} as const;
