export function safeReturnUrl(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  if (/[\u0000-\u001f]/.test(value)) return null;

  const routePath = value.split(/[?#]/, 1)[0];
  if (routePath === '/session-recovery') return null;
  return value;
}
