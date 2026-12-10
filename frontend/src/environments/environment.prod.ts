// Cloudflare serves the frontend and API from the same origin. Docker builds
// replace this value with their configured API base URL at image-build time.
export const environment = {
  production: true,
  apiBaseUrl: '/api',
  firebase: {
    apiKey: 'AIzaSyCTIuKzHMusdRSRazDyoHfDZ0608HCldq4',
    authDomain: 'flowboard-project-f4258.firebaseapp.com',
    projectId: 'flowboard-project-f4258',
    appId: '1:254743930115:web:9d03141a148ce1c27d7536',
  },
} as const;
