// Asks GitHub for the newest release. Nothing about the user is sent.
export function isNewer(candidate, current) {
  const [a, b] = [candidate, current].map((v) => v.split('.').map(Number));
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}

export const releasesPage = (repoUrl) => `${repoUrl}/releases/latest`;

// resolves to the latest version number; throws when GitHub cannot be reached or there is no release
export async function latestVersion(repoUrl, timeout = 8000) {
  const api = `${repoUrl.replace('://github.com/', '://api.github.com/repos/')}/releases/latest`;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    const response = await fetch(api, { signal: abort.signal, cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const version = /^v?(\d+\.\d+\.\d+)$/.exec((await response.json()).tag_name)?.[1];
    if (!version) throw new Error('unexpected release name');
    return version;
  } finally {
    clearTimeout(timer);
  }
}
