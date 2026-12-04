/** Where to go after signing in: a home page the person was looking at, never anywhere else. */
export function afterSignIn(search = typeof window === 'undefined' ? '' : window.location.search): string {
  const n = new URLSearchParams(search).get('next') ?? '';
  return /^\/homes\/[0-9a-f-]{36}$/i.test(n) ? n : '/';
}
