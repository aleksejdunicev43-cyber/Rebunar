/**
 * REBUNAR — API CLIENT
 * Единая точка взаимодействия с сервером.
 */

const API_BASE = '/api';
const CSRF_ERROR = 'Недействительный CSRF-токен';
let csrfToken = null;
let csrfTokenPromise = null;

async function loadCsrfToken() {
  const response = await fetch(`${API_BASE}/auth/csrf`, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store'
  });

  if (!response.ok) {
    throw new Error('Не удалось получить защитный токен');
  }

  const data = await response.json();
  csrfToken = response.headers.get('X-CSRF-Token') || data.csrf_token || null;

  if (!csrfToken) {
    throw new Error('Сервер не вернул защитный токен');
  }

  return csrfToken;
}

async function ensureCsrfToken() {
  if (csrfToken) return csrfToken;

  if (!csrfTokenPromise) {
    csrfTokenPromise = loadCsrfToken().finally(() => {
      csrfTokenPromise = null;
    });
  }

  return csrfTokenPromise;
}

function resetCsrfToken() {
  csrfToken = null;
  csrfTokenPromise = null;
}

async function request(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const config = {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      ...options.headers
    }
  };

  if (options.body !== undefined) {
    if (options.body instanceof FormData) {
      config.body = options.body;
    } else {
      config.headers['Content-Type'] = 'application/json';
      config.body = JSON.stringify(options.body);
    }
  }

  let attempt = 0;

  while (true) {
    if (unsafe) {
      const token = await ensureCsrfToken();
      config.headers['X-CSRF-Token'] = token;
    }

    let response;

    try {
      response = await fetch(`${API_BASE}${path}`, config);
    } catch {
      throw new Error('Не удалось подключиться к серверу');
    }

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error('Сервер вернул некорректный ответ');
    }

    const responseToken = response.headers.get('X-CSRF-Token');
    if (responseToken) csrfToken = responseToken;

    if (!response.ok && response.status === 400 && data.error === CSRF_ERROR && attempt === 0) {
      resetCsrfToken();
      attempt += 1;
      continue;
    }

    if (!response.ok) {
      throw new Error(data.error || `Ошибка сервера: ${response.status}`);
    }

    if (path === '/login' || path === '/logout') {
      resetCsrfToken();
    }

    return data;
  }
}

export const api = {
  get(path) {
    return request(path);
  },

  post(path, body) {
    return request(path, {
      method: 'POST',
      body
    });
  },

  upload(path, formData) {
    return request(path, {
      method: 'POST',
      body: formData
    });
  },

  put(path, body) {
    return request(path, {
      method: 'PUT',
      body
    });
  },

  delete(path) {
    return request(path, {
      method: 'DELETE'
    });
  }
};
