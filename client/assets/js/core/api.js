export class ClientApiError extends Error {
  constructor(status, code, message, details = []) {
    super(message || code);
    this.status = status;
    this.code = code || 'INTERNAL_ERROR';
    this.details = details;
  }
}

async function request(method, path, { body, isFormData = false } = {}) {
  const headers = {};
  let payload;

  if (body !== undefined) {
    if (isFormData) {
      payload = body;
    } else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: payload,
    credentials: 'same-origin',
  });

  if (res.status === 204) return null;

  const contentType = res.headers.get('content-type') || '';
  const json = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const errObj = json?.error || {};
    throw new ClientApiError(res.status, errObj.code, errObj.message, errObj.details);
  }

  return json;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  del: (path) => request('DELETE', path),
  upload: (path, formData) => request('POST', path, { body: formData, isFormData: true }),
};
