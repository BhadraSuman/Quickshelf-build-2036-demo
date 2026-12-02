export interface FormattedApiError {
  title: string;
  message: string;
  details: string;
  isNetworkError: boolean;
  isServerError: boolean;
  statusCode?: number;
  traceId?: string;
}

function extractReadableErrorMessage(rawError: unknown): string {
  if (!rawError) return '';
  if (typeof rawError === 'string') return rawError.trim();
  if (Array.isArray(rawError)) {
    return rawError
      .map((issue: any) => {
        if (typeof issue === 'string') return issue;
        const field = Array.isArray(issue?.path) && issue.path.length > 0 ? issue.path.join('.') : '';
        const msg = issue?.message || JSON.stringify(issue);
        return field ? `${field}: ${msg}` : msg;
      })
      .filter(Boolean)
      .join('; ');
  }
  if (typeof rawError === 'object') {
    const obj = rawError as Record<string, unknown>;
    if (typeof obj.message === 'string') return obj.message;
    if (typeof obj.error === 'string') return obj.error;
    try {
      return JSON.stringify(obj);
    } catch {
      return String(obj);
    }
  }
  return String(rawError);
}

export async function parseApiErrorResponse(
  res: Response,
  fallbackAction: string
): Promise<FormattedApiError> {
  const statusCode = res.status;
  const isServerError = statusCode >= 500;
  const traceId = res.headers.get('x-trace-id') || undefined;

  let bodyData: any = null;
  let rawText = '';
  try {
    rawText = await res.text();
    if (rawText) {
      bodyData = JSON.parse(rawText);
    }
  } catch {
    // Non-JSON response body (e.g. HTML 502/504 gateway page)
  }

  const parsedTraceId = bodyData?.traceId || traceId;
  const serverReason =
    extractReadableErrorMessage(bodyData?.error) ||
    extractReadableErrorMessage(bodyData?.message) ||
    (rawText && !rawText.trim().startsWith('<') ? rawText.trim().slice(0, 200) : '') ||
    res.statusText ||
    fallbackAction;

  const title = isServerError
    ? `Server Error (HTTP ${statusCode})`
    : statusCode === 401 || statusCode === 403
    ? `Access Error (HTTP ${statusCode})`
    : statusCode === 409
    ? `Duplicate / Conflict (HTTP 409)`
    : `Request Error (HTTP ${statusCode})`;

  const message = isServerError
    ? `${fallbackAction}: Server returned HTTP ${statusCode} — ${serverReason}`
    : `${fallbackAction}: ${serverReason}`;

  const detailParts = [`HTTP ${statusCode} (${res.statusText || 'Error'})`];
  if (parsedTraceId) detailParts.push(`Trace ID: ${parsedTraceId}`);
  if (serverReason && serverReason !== message) detailParts.push(serverReason);

  return {
    title,
    message,
    details: detailParts.join(' • '),
    isNetworkError: false,
    isServerError,
    statusCode,
    traceId: parsedTraceId,
  };
}

export function formatCatchError(err: unknown, fallbackAction: string): FormattedApiError {
  const errObj = err instanceof Error ? err : new Error(String(err || 'Unknown error'));
  const rawMsg = errObj.message || '';
  const lower = rawMsg.toLowerCase();

  const isNetworkError =
    errObj.name === 'TypeError' ||
    errObj.name === 'AbortError' ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('err_network') ||
    lower.includes('econnrefused');

  if (isNetworkError) {
    return {
      title: 'Network Error',
      message: `${fallbackAction}: Cannot reach QuickShelf API server. Check your internet connection or server availability.`,
      details: `Network failure: ${rawMsg || 'Connection interrupted'}`,
      isNetworkError: true,
      isServerError: false,
    };
  }

  return {
    title: 'Unexpected Error',
    message: `${fallbackAction}: ${rawMsg || 'Unexpected client error'}`,
    details: rawMsg || 'Unexpected error',
    isNetworkError: false,
    isServerError: false,
  };
}
