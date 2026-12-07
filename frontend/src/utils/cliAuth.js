import api from '../services/api';

const STORAGE_KEYS = {
  port: 'cli_port',
  redirectUri: 'cli_redirect_uri',
  client: 'cli_client',
};

function firstQueryValue(val) {
  return Array.isArray(val) ? val[0] : val;
}

export function persistCliAuthParams(query = {}) {
  if (typeof sessionStorage === 'undefined') return;
  const cliPort = firstQueryValue(query.cli_port);
  const redirectUri = firstQueryValue(query.redirect_uri);
  const client = firstQueryValue(query.client);

  if (cliPort) sessionStorage.setItem(STORAGE_KEYS.port, String(cliPort));
  if (redirectUri) sessionStorage.setItem(STORAGE_KEYS.redirectUri, String(redirectUri));
  if (client) sessionStorage.setItem(STORAGE_KEYS.client, String(client));
}

export function getPendingCliAuth(query = {}) {
  const storage = typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  const cliPort = firstQueryValue(query.cli_port) || storage?.getItem(STORAGE_KEYS.port) || '';
  const redirectUri =
    firstQueryValue(query.redirect_uri) || storage?.getItem(STORAGE_KEYS.redirectUri) || '';
  const clientName =
    firstQueryValue(query.client) || storage?.getItem(STORAGE_KEYS.client) || 'CLI Auto-Generated';

  return { cliPort, redirectUri, clientName };
}

export function clearCliAuthParams() {
  if (typeof sessionStorage === 'undefined') return;
  sessionStorage.removeItem(STORAGE_KEYS.port);
  sessionStorage.removeItem(STORAGE_KEYS.redirectUri);
  sessionStorage.removeItem(STORAGE_KEYS.client);
}

function isSafeLoopbackTarget(cliPort, redirectUri) {
  if (cliPort) {
    return /^\d{1,5}$/.test(String(cliPort));
  }
  if (redirectUri) {
    try {
      const parsed = new URL(redirectUri);
      return (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
      );
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * If a CLI or extension callback target is pending, mint an API key and redirect to it.
 * Returns true if a redirect was initiated.
 */
export async function completeCliAuthRedirect(query = {}) {
  const { cliPort, redirectUri, clientName } = getPendingCliAuth(query);
  if (!cliPort && !redirectUri) return false;
  if (!isSafeLoopbackTarget(cliPort, redirectUri)) {
    clearCliAuthParams();
    return false;
  }

  const res = await api.post('/user/api-keys', { name: clientName });
  const newKey = res.data?.key;
  if (!newKey) {
    throw new Error('Server did not return a CLI API key.');
  }

  clearCliAuthParams();

  const targetUri = cliPort ? `http://localhost:${cliPort}/callback` : redirectUri;
  const sep = targetUri.includes('?') ? '&' : '?';
  window.location.href = `${targetUri}${sep}token=${encodeURIComponent(newKey)}`;
  return true;
}
