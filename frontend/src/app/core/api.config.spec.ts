import { validateApiBaseUrl } from './api.config';

describe('validateApiBaseUrl', () => {
  it.each([
    'http://localhost:5000/api',
    'https://api.localhost/api',
    'http://127.0.0.1:5000/api',
    'http://127.42.7.9/api',
    'http://[::1]:5000/api',
    'http://0.0.0.0:5000/api',
  ])('rejects production URL %s', (apiUrl) => {
    expect(() => validateApiBaseUrl(apiUrl, true)).toThrow();
  });

  it('accepts the same-origin /api route in production', () => {
    expect(validateApiBaseUrl('/api', true)).toBe('/api');
  });

  it.each(['/other', 'api', '//example.com/api'])(
    'rejects invalid relative production URL %s',
    (apiUrl) => {
      expect(() => validateApiBaseUrl(apiUrl, true)).toThrow();
    },
  );

  it('accepts the localhost development URL', () => {
    expect(validateApiBaseUrl('http://localhost:5000/api', false)).toBe(
      'http://localhost:5000/api',
    );
  });

  it('accepts a non-local production URL', () => {
    expect(validateApiBaseUrl('https://api.flowboard.example/api', true)).toBe(
      'https://api.flowboard.example/api',
    );
  });
});
