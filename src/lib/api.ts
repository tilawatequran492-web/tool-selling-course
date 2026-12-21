let adminMemoryToken: string | null = null;
let clientMemoryToken: string | null = null;

export function setAdminMemoryToken(token: string | null): void {
  adminMemoryToken = token;
}

export function setClientMemoryToken(token: string | null): void {
  clientMemoryToken = token;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { scope?: 'client' | 'admin' } = {}
): Promise<T> {
  const { scope = 'client', headers, body, ...rest } = options;
  const token = scope === 'admin' ? adminMemoryToken : clientMemoryToken;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const mergedHeaders: Record<string, string> = {
    'X-Requested-With': 'VesperApp',
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(headers as Record<string, string> | undefined),
  };

  const response = await fetch(url, {
    credentials: 'include',
    ...rest,
    headers: mergedHeaders,
    body,
  });

  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${response.status})`;
    const err = new Error(errMsg) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

  return data as T;
}
