/**
 * Resolve the public frontend base URL for email links, QR codes, and notifications.
 * Uses FRONTEND_URL from env when set to a non-localhost domain; otherwise defaults
 * to the production domain unless explicitly running in development mode.
 */
export const getFrontendUrl = () => {
  const envUrl = process.env.FRONTEND_URL?.trim();
  if (envUrl && !envUrl.includes('localhost') && !envUrl.includes('127.0.0.1')) {
    return envUrl.replace(/\/+$/, '');
  }
  if (process.env.NODE_ENV === 'development') {
    return (envUrl || 'http://localhost:3000').replace(/\/+$/, '');
  }
  return 'https://brixify.org';
};

/**
 * Build an absolute frontend URL from a relative path (e.g. '/dashboard/student/payments').
 */
export const buildFrontendUrl = (path = '') => {
  if (!path) return getFrontendUrl();
  if (/^https?:\/\//i.test(path)) return path;
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${getFrontendUrl()}${cleanPath}`;
};

