import axios from 'axios';
import router from '../router';
import Swal from 'sweetalert2';

const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1',
    headers: {
        'Content-Type': 'application/json',
    },
});

// Dynamically attach a fresh Clerk session JWT (or fallback token) on every request
api.interceptors.request.use(
    async (config) => {
        if (typeof window !== 'undefined') {
            const clerk = window.Clerk;
            if (clerk?.loaded && clerk?.session) {
                try {
                    const token = await clerk.session.getToken();
                    if (token) {
                        config.headers.Authorization = `Bearer ${token}`;
                        return config;
                    }
                } catch (err) {
                    console.warn('Failed to get Clerk session token:', err);
                }
            }
            const fallbackToken = localStorage.getItem('token');
            if (fallbackToken) {
                config.headers.Authorization = `Bearer ${fallbackToken}`;
            }
        }
        return config;
    },
    (error) => Promise.reject(error)
);

// Handle subscription/limit errors and 401 unauthorized responses
api.interceptors.response.use(
    (response) => response,
    async (error) => {
        if (error.response && error.response.status === 403) {
            const detailMsg = error.response.data?.detail || '';
            const isLimitError =
                detailMsg.toLowerCase().includes('limit') ||
                detailMsg.toLowerCase().includes('subscription') ||
                detailMsg.toLowerCase().includes('pro');

            if (isLimitError) {
                Swal.fire({
                    icon: 'warning',
                    title: 'Upgrade Required',
                    text: detailMsg || 'Active subscription required. Please upgrade to Pro.',
                    confirmButtonColor: '#3b82f6',
                    confirmButtonText: 'View Upgrade Options',
                }).then(() => {
                    router.push('/billing');
                });
                return Promise.reject(error);
            }
        }

        if (error.response && error.response.status === 413) {
            const detailMsg = error.response.data?.detail || 'This file exceeds your current plan limits.';
            Swal.fire({
                icon: 'error',
                title: 'Limit Exceeded',
                text: detailMsg,
                confirmButtonColor: '#3b82f6',
            });
            return Promise.reject(error);
        }

        if (error.response && error.response.status === 401) {
            const { useAuthStore } = await import('../stores/auth');
            const authStore = useAuthStore();
            const clerkSignedIn = typeof window !== 'undefined' && !!window.Clerk?.session;

            if (!clerkSignedIn) {
                await authStore.logout();
                const requiresAuth = router.currentRoute.value.meta?.requiresAuth;
                if (requiresAuth) {
                    router.push({
                        path: '/login',
                        query: { redirect: router.currentRoute.value.fullPath },
                    });
                }
            }
        }

        return Promise.reject(error);
    }
);

export default api;
