// Fetch wrapper: JSON, cookies, CSRF double-submit and stable error codes.

import { apiUrl } from "./base";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** The CSRF cookie of Nabu (nabu_csrf: other products may share the base domain). */
export function csrfToken(): string {
  const m = document.cookie.match(/(?:^|;\s*)nabu_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

type Body = Record<string, unknown> | unknown[] | FormData | Blob | undefined;

export async function request<T>(method: string, path: string, body?: Body, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET" && method !== "HEAD") headers["X-CSRF-Token"] = csrfToken();
  let payload: BodyInit | undefined;
  if (body instanceof FormData || body instanceof Blob) payload = body;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let res: Response;
  try {
    // include: the API lives on nabu-api.<domain>, the site on nabu.<domain>.
    res = await fetch(apiUrl(path), { method, headers, body: payload, credentials: "include", ...init });
  } catch {
    throw new ApiError(0, "network", "network error");
  }
  if (res.status === 204 || res.status === 202) {
    const text = await res.text();
    return (text ? safeJSON(text) : undefined) as T;
  }
  const text = await res.text();
  const data = text ? safeJSON(text) : undefined;
  if (!res.ok) throw apiError(res, data);
  return data as T;
}

/** The error of an answer: the stable code of the API, or `http_<status>` when the answer has none. */
function apiError(res: Response, data: unknown): ApiError {
  const err = (data as { error?: { code?: string; message?: string; details?: Record<string, unknown> } })?.error;
  return new ApiError(res.status, err?.code ?? `http_${res.status}`, err?.message ?? res.statusText, err?.details ?? {});
}

function safeJSON(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The content of a file (an attachment for its preview); the session cookie goes with it. */
async function blob(path: string): Promise<Blob> {
  return (await raw(path)).blob();
}

/** The answer of a GET with the session cookie, its headers included; an answer with an error throws. */
async function raw(path: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(apiUrl(path), { credentials: "include" });
  } catch {
    throw new ApiError(0, "network", "network error");
  }
  if (!res.ok) {
    const text = await res.text();
    throw apiError(res, text ? safeJSON(text) : undefined);
  }
  return res;
}

/** An upload with the share of the body on its way and the cancellation of the request (CHAT-09). */
function upload<T>(path: string, form: FormData, onProgress?: (share: number) => void, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.withCredentials = true;
    xhr.open("POST", apiUrl(path), true);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("X-CSRF-Token", csrfToken());
    if (onProgress) {
      xhr.upload.addEventListener("progress", (e) => {
        if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
      });
    }
    const abort = () => {
      xhr.abort();
      const err = new Error("cancelled");
      err.name = "AbortError";
      reject(err);
    };
    if (signal) {
      if (signal.aborted) return abort();
      signal.addEventListener("abort", abort, { once: true });
    }
    const done = () => {
      const status = xhr.status;
      const text = xhr.responseText;
      const data = text ? safeJSON(text) : undefined;
      if (status === 204 || status === 202) return resolve((text ? data : undefined) as T);
      if (status < 200 || status >= 300) {
        const err = (data as { error?: { code?: string; message?: string; details?: Record<string, unknown> } })?.error;
        return reject(new ApiError(status, err?.code ?? `http_${status}`, err?.message ?? xhr.statusText, err?.details ?? {}));
      }
      resolve(data as T);
    };
    xhr.addEventListener("load", done);
    xhr.addEventListener("error", () => reject(new ApiError(0, "network", "network error")));
    xhr.addEventListener("abort", () => { const err = new Error("cancelled"); err.name = "AbortError"; reject(err); });
    xhr.send(form);
  });
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: Body) => request<T>("POST", path, body ?? {}),
  put: <T>(path: string, body?: Body) => request<T>("PUT", path, body ?? {}),
  patch: <T>(path: string, body?: Body) => request<T>("PATCH", path, body ?? {}),
  del: <T>(path: string, body?: Body) => request<T>("DELETE", path, body),
  upload,
  blob,
  raw,
};

export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.set(k, String(v));
  const s = u.toString();
  return s ? `?${s}` : "";
}
