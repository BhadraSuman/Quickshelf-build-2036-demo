let cachedAccessToken = '';
let tokenExpiry = 0;
let refreshPromise: Promise<string> | null = null;

/**
 * Shared Zoho OAuth 2.0 access token cache (India DC - accounts.zoho.in)
 * Uses in-flight refresh coalescing so concurrent callers share one OAuth refresh.
 */
export async function getZohoAccessToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<string> {
  const now = Date.now();
  if (cachedAccessToken && now < tokenExpiry - 60_000) {
    return cachedAccessToken;
  }

  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    const params = new URLSearchParams({
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
    });

    const res = await fetch('https://accounts.zoho.in/oauth/v2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      throw new Error(`Failed to refresh Zoho token (HTTP ${res.status})`);
    }

    cachedAccessToken = data.access_token;
    tokenExpiry = Date.now() + (data.expires_in || 3600) * 1000;
    return cachedAccessToken;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}
