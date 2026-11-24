import api from './api';

const persistSession = (data) => {
  localStorage.setItem('accessToken', data.accessToken);
  localStorage.setItem('refreshToken', data.refreshToken);
  localStorage.setItem('user', JSON.stringify(data.user));
};

export const register = async (payload) => {
  const { data } = await api.post('/auth/register', payload);
  persistSession(data);
  return data.user;
};

export const login = async (payload) => {
  const { data } = await api.post('/auth/login', payload);
  persistSession(data);
  return data.user;
};

export const logout = async () => {
  try {
    await api.post('/auth/logout');
  } catch {
    // Best effort: if the server call fails (offline, expired session) we still sign out locally.
  } finally {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
  }
};

export const getMe = async () => {
  const { data } = await api.get('/auth/me');
  return data.user;
};

export const updateProfile = async (payload) => {
  const { data } = await api.put('/auth/update-profile', payload);
  localStorage.setItem('user', JSON.stringify(data.user));
  return data.user;
};

export const changePassword = async (payload) => {
  const { data } = await api.put('/auth/change-password', payload);
  // Changing the password invalidates every older token, so keep this device signed in with the new ones.
  if (data.accessToken) localStorage.setItem('accessToken', data.accessToken);
  if (data.refreshToken) localStorage.setItem('refreshToken', data.refreshToken);
  return data;
};

export const forgotPassword = async (email) => {
  const { data } = await api.post('/auth/forgot-password', { email });
  return data;
};

export const resetPassword = async (token, password) => {
  const { data } = await api.put(`/auth/reset-password/${token}`, { password });
  persistSession(data);
  return data.user;
};

export const getStoredUser = () => {
  const raw = localStorage.getItem('user');
  return raw ? JSON.parse(raw) : null;
};
