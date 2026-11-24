import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL,
  headers: { 'Content-Type': 'application/json' },
});

// Attach access token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Endpoints where a 401 means "wrong credentials / bad link", not "your session expired".
const AUTH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/forgot-password', '/auth/reset-password'];

const endSession = () => {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
  if (!window.location.pathname.includes('/login')) {
    window.location.href = '/login';
  }
};

// While one refresh is in flight, every other request that hits a 401 waits for the same
// result instead of firing its own refresh call.
let refreshPromise = null;

const refreshAccessToken = () => {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = localStorage.getItem('refreshToken');
      if (!refreshToken) throw new Error('No refresh token');
      // Plain axios (not `api`) so this call doesn't go through the interceptors below.
      const { data } = await axios.post(`${baseURL}/auth/refresh`, { refreshToken });
      localStorage.setItem('accessToken', data.accessToken);
      if (data.refreshToken) localStorage.setItem('refreshToken', data.refreshToken);
      return data.accessToken;
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
};

// On a 401 from a normal endpoint: try once to get a new access token and replay the request.
// Only if that fails is the user actually signed out.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const isAuthCall = AUTH_PATHS.some((path) => original?.url?.includes(path));

    if (error.response?.status !== 401 || !original || isAuthCall) {
      return Promise.reject(error);
    }

    if (original._retried) {
      endSession();
      return Promise.reject(error);
    }

    try {
      const newToken = await refreshAccessToken();
      original._retried = true;
      original.headers.Authorization = `Bearer ${newToken}`;
      return api(original);
    } catch {
      endSession();
      return Promise.reject(error);
    }
  }
);

export default api;
