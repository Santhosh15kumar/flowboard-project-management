import { InjectionToken } from '@angular/core';
import { environment } from '../../environments/environment';

export function validateApiBaseUrl(apiBaseUrl: string, production: boolean): string {
  apiBaseUrl = apiBaseUrl.trim();

  if (!apiBaseUrl || apiBaseUrl.includes('__SET_PRODUCTION_API_URL__')) {
    throw new Error('A production API URL must be configured before deploying FlowBoard.');
  }

  // Allow only the intended same-origin API route.
  if (apiBaseUrl === '/api') {
    return apiBaseUrl;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(apiBaseUrl);
  } catch {
    throw new Error('The FlowBoard API URL must be an absolute HTTP or HTTPS URL.');
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('The FlowBoard API URL must use HTTP or HTTPS.');
  }

  const hostname = parsedUrl.hostname
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
    .replace(/\.$/, '');

  const isLocalhost = hostname === 'localhost' || hostname.endsWith('.localhost');
  const isIpv4Loopback = /^127(?:\.\d{1,3}){3}$/.test(hostname);
  const isIpv6Loopback = hostname === '::1';

  if (production && (isLocalhost || isIpv4Loopback || isIpv6Loopback || hostname === '0.0.0.0')) {
    throw new Error(
      'The production FlowBoard API URL cannot point to a loopback or unspecified host.',
    );
  }

  return apiBaseUrl.replace(/\/$/, '');
}

function getApiBaseUrl(): string {
  return validateApiBaseUrl(environment.apiBaseUrl, environment.production);
}

export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: getApiBaseUrl,
});
