import api from './api';

export const getPlatformStats = async () => {
  const { data } = await api.get('/admin/stats');
  return data;
};

export const getAllUsers = async (params = {}) => {
  const { data } = await api.get('/users', { params });
  return data;
};

export const deactivateUser = async (id) => {
  const { data } = await api.put(`/users/${id}/deactivate`);
  return data;
};

export const activateUser = async (id) => {
  const { data } = await api.put(`/users/${id}/activate`);
  return data;
};

export const getAllCoursesAdmin = async (params = {}) => {
  const { data } = await api.get('/courses', { params: { ...params, status: 'all', limit: 50 } });
  return data;
};
