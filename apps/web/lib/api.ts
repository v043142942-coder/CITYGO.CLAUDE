import axios from 'axios';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export const api = axios.create({
  baseURL: `${API_URL}/api/v1`,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    if (err.response?.status === 401 && typeof window !== 'undefined') {
      const refresh = localStorage.getItem('refreshToken');
      if (refresh) {
        try {
          const { data } = await axios.post(`${API_URL}/api/v1/auth/refresh`, { refreshToken: refresh });
          localStorage.setItem('accessToken', data.data.accessToken);
          err.config.headers.Authorization = `Bearer ${data.data.accessToken}`;
          return api(err.config);
        } catch {
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          window.location.href = '/auth/login';
        }
      }
    }
    return Promise.reject(err);
  }
);

// ─── Auth ──────────────────────────────────────────────────────────────────────
export const authApi = {
  login: (data: { phoneOrEmail: string; password: string }) =>
    api.post('/auth/login', data),
  register: (data: { email: string; phone: string; firstName: string; lastName: string; password: string }) =>
    api.post('/auth/register', data),
  verifyOtp: (data: { phone: string; otp: string }) =>
    api.post('/auth/verify-otp', data),
  forgotPassword: (phoneOrEmail: string) =>
    api.post('/auth/forgot-password', { phoneOrEmail }),
  resetPassword: (data: { phone: string; otp: string; newPassword: string }) =>
    api.post('/auth/reset-password', data),
  logout: () => api.post('/auth/logout'),
  me: () => api.get('/customers/me'),
};

// ─── Restaurants ──────────────────────────────────────────────────────────────
export const restaurantsApi = {
  list: (params: { lat: number; lng: number; radius?: number; category?: string; search?: string; sort?: string }) =>
    api.get('/restaurants', { params }),
  get: (slug: string) => api.get(`/restaurants/${slug}`),
  getReviews: (id: string, page = 1) => api.get(`/restaurants/${id}/reviews`, { params: { page } }),
};

// ─── Orders ───────────────────────────────────────────────────────────────────
export const ordersApi = {
  create: (data: object) => api.post('/orders', data),
  getMyOrders: () => api.get('/customers/me/orders'),
  get: (id: string) => api.get(`/orders/${id}`),
  cancel: (id: string, reason: string) => api.post(`/orders/${id}/cancel`, { reason }),
  confirmPayment: (id: string, paymentIntentId: string) =>
    api.post(`/orders/${id}/confirm-payment`, { paymentIntentId }),
};

// ─── User ─────────────────────────────────────────────────────────────────────
export const userApi = {
  getProfile: () => api.get('/customers/me'),
  updateProfile: (data: object) => api.put('/customers/me', data),
  getAddresses: () => api.get('/customers/me/addresses'),
  addAddress: (data: object) => api.post('/customers/me/addresses', data),
  deleteAddress: (id: string) => api.delete(`/customers/me/addresses/${id}`),
};
