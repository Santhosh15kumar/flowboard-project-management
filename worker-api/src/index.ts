import type { Env } from './env.js';
import { authenticationError, handleAuth, resolveApplicationUser } from './routes/auth.js';
import { handleResources } from './routes/resources.js';

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/health') {
      if (request.method !== 'GET') return json({ success: false, message: 'Method not allowed' }, 405);
      return json({ success: true, message: 'FlowBoard API is running', timestamp: new Date().toISOString() });
    }
    if (pathname.startsWith('/api/auth/')) return handleAuth(request, env);
    if (pathname.startsWith('/api/projects/') || pathname === '/api/projects' ||
        pathname.startsWith('/api/tasks/') || pathname.startsWith('/api/dashboard/')) {
      try {
        const user = await resolveApplicationUser(request, env);
        return handleResources(request, env, user);
      } catch (error) {
        return authenticationError(error);
      }
    }
    return json({ success: false, message: 'Not found' }, 404);
  },
} satisfies ExportedHandler<Env>;
