import api from './api';

export const listProjects = async (includeArchived = false, includeStats = true) => {
  const response = await api.get('/projects/', { params: { include_archived: includeArchived, include_stats: includeStats } });
  return response.data;
};

export const getProject = async (projectId, includeStats = true) => {
  const response = await api.get(`/projects/${projectId}`, { params: { include_stats: includeStats } });
  return response.data;
};

export const createProject = async (payload) => {
  const response = await api.post('/projects/', payload);
  return response.data;
};

export const updateProject = async (projectId, payload) => {
  const response = await api.put(`/projects/${projectId}`, payload);
  return response.data;
};

export const archiveProject = async (projectId) => {
  const response = await api.delete(`/projects/${projectId}`);
  return response.data;
};

export const restoreProject = async (projectId) => {
  const response = await api.post(`/projects/${projectId}/restore`);
  return response.data;
};

export const deleteProjectPermanent = async (projectId) => {
  const response = await api.delete(`/projects/${projectId}`, { params: { permanent: true } });
  return response.data;
};

export const getPublishStatus = async (projectId) => {
  const response = await api.get(`/projects/${projectId}/publish/status`);
  return response.data;
};

export const getPublishItems = async (projectId) => {
  const response = await api.get(`/projects/${projectId}/publish/items`);
  return response.data;
};

export const previewPublishSpace = async (projectId, payload) => {
  const response = await api.post(`/projects/${projectId}/publish/preview`, payload);
  return response.data;
};

export const publishSpace = async (projectId, payload) => {
  const response = await api.post(`/projects/${projectId}/publish`, payload);
  return response.data;
};

export const revokePublishedSpace = async (projectId) => {
  const response = await api.post(`/projects/${projectId}/publish/revoke`);
  return response.data;
};

export const getPublicSpace = async (slug, version = null) => {
  const params = version ? { v: version } : {};
  const response = await api.get(`/public/spaces/${slug}`, { params });
  return response.data;
};

export const duplicatePublicSpace = async (slug, version = null) => {
  const params = version ? { v: version } : {};
  const response = await api.post(`/public/spaces/${slug}/duplicate`, null, { params });
  return response.data;
};

export const reportPublicSpace = async (slug, reason) => {
  const response = await api.post(`/public/spaces/${slug}/report`, { reason });
  return response.data;
};
