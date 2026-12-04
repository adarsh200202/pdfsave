import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';
export const TOKEN_STORAGE_KEY = 'docvault_token';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const requestUrl = error.config?.url || '';
      if (!requestUrl.includes('/auth/login')) {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        window.dispatchEvent(new CustomEvent('docvault:unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);

export function getErrorMessage(error, fallback = 'An unexpected error occurred.') {
  return error?.response?.data?.message || error?.message || fallback;
}

export async function fetchPdfArrayBuffer(relativeApiPath) {
  const response = await api.get(relativeApiPath, {
    responseType: 'arraybuffer',
  });
  return response.data;
}

export async function downloadProtectedFile(relativeApiPath, fallbackFilename = 'document.pdf') {
  const response = await api.get(relativeApiPath, {
    responseType: 'blob',
  });
  const disposition = response.headers['content-disposition'] || '';
  const match = /filename="?([^";\n]+)"?/i.exec(disposition);
  const fileName = match?.[1] || fallbackFilename;

  const blob = new Blob([response.data], { type: response.headers['content-type'] || 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

export const authApi = {
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data),
  logout: () => api.post('/auth/logout').then((r) => r.data),
  me: () => api.get('/auth/me').then((r) => r.data),
};

export const adminStaffApi = {
  list: (params) => api.get('/admin/staff', { params }).then((r) => r.data),
  getById: (id) => api.get(`/admin/staff/${id}`).then((r) => r.data),
  create: (payload) => api.post('/admin/staff', payload).then((r) => r.data),
  update: (id, payload) => api.put(`/admin/staff/${id}`, payload).then((r) => r.data),
  remove: (id) => api.delete(`/admin/staff/${id}`).then((r) => r.data),
};

export const adminDocumentsApi = {
  inspect: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api
      .post('/admin/documents/inspect', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  upload: (formData) =>
    api
      .post('/admin/documents/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data),
  list: (params) => api.get('/admin/documents', { params }).then((r) => r.data),
  getById: (id) => api.get(`/admin/documents/${id}`).then((r) => r.data),
  assign: (id, payload) => api.post(`/admin/documents/${id}/assign`, payload).then((r) => r.data),
  getSubmissions: (id) => api.get(`/admin/documents/${id}/submissions`).then((r) => r.data),
  getActivity: (id, params) => api.get(`/admin/documents/${id}/activity`, { params }).then((r) => r.data),
  reopen: (id, payload) => api.post(`/admin/documents/${id}/reopen`, payload).then((r) => r.data),
};

export const staffApi = {
  listDocuments: (params) => api.get('/staff/documents', { params }).then((r) => r.data),
  getEditor: (id) => api.get(`/staff/documents/${id}/editor`).then((r) => r.data),
  saveDraft: (id, payload) => api.post(`/staff/documents/${id}/save-draft`, payload).then((r) => r.data),
  submit: (id, payload) => api.post(`/staff/documents/${id}/submit`, payload).then((r) => r.data),
};

export const reportsApi = {
  overview: () => api.get('/admin/reports/overview').then((r) => r.data),
  staffPerformance: () => api.get('/admin/reports/staff-performance').then((r) => r.data),
  exportCsv: (status = 'all') =>
    downloadProtectedFile(`/admin/reports/export?status=${encodeURIComponent(status)}`, 'docvault-report.csv'),
};

export default api;
