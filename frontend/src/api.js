export function getApiBaseUrl(envObj = import.meta.env) {
  return (envObj?.VITE_API_BASE_URL || "").replace(/\/+$/, "");
}

export async function apiFetch(path, { method = "GET", body, token, baseUrl = getApiBaseUrl() } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    credentials: "include",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) {
    return { ok: true, status: 204, data: null };
  }

  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, ...json };
}
