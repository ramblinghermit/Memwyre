import { defineStore } from 'pinia';
import api from '../services/api';
import {
    migrateOnboardingLegacyState,
    readScopedBoolean,
    writeScopedBoolean,
} from '../utils/onboardingState';

function getStorage() {
    if (typeof localStorage !== 'undefined') return localStorage;
    return {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {},
    };
}

// --- Extension Token Relay ---
// Broadcasts auth state to the Memwyre browser extension via postMessage.
// auth_relay.js (content script) catches these and relays to the background script.
function broadcastToExtension(type, token, refreshToken, user) {
    if (typeof window === 'undefined') return;

    const payload = { type };
    if (type === 'MEMWYRE_AUTH_SUCCESS') {
        payload.token = token;
        payload.refreshToken = refreshToken;
        payload.user = user ? JSON.parse(JSON.stringify(user)) : null;
    }
    [0, 500, 1500].forEach((delay) => {
        setTimeout(() => window.postMessage(payload, '*'), delay);
    });
}

let _relayListenerAttached = false;
function attachRelayListener(store) {
    if (typeof window === 'undefined' || _relayListenerAttached) return;
    _relayListenerAttached = true;
    window.addEventListener('message', (event) => {
        if (event.source !== window) return;
        if (event.data?.type === 'MEMWYRE_RELAY_READY' && store.extensionToken) {
            broadcastToExtension('MEMWYRE_AUTH_SUCCESS', store.extensionToken, null, store.user);
        }
    });
}

export const useAuthStore = defineStore('auth', {
    state: () => {
        const storage = getStorage();
        let user = null;
        let hasCompletedOnboarding = false;

        const lastKnown = storage.getItem('lastKnownUser');
        if (lastKnown) {
            try {
                user = JSON.parse(lastKnown);
                if (user?.onboarding_completed) {
                    hasCompletedOnboarding = true;
                } else if (user?.id) {
                    hasCompletedOnboarding = readScopedBoolean(storage, user.id, 'completed', false);
                }
            } catch (_) {}
        }

        const clerkSignedIn = typeof window !== 'undefined' && !!window.Clerk?.session;

        return {
            user,
            token: null,
            extensionToken: storage.getItem('extensionToken') || null,
            refreshToken: null,
            isAuthenticated: clerkSignedIn,
            hasCompletedOnboarding,
        };
    },
    actions: {
        async syncWithClerk(clerkUser, isSignedIn) {
            const storage = getStorage();
            if (!isSignedIn || !clerkUser) {
                this.user = null;
                this.token = null;
                this.isAuthenticated = false;
                this.hasCompletedOnboarding = false;
                storage.removeItem('lastKnownUser');
                storage.removeItem('extensionToken');
                broadcastToExtension('MEMWYRE_AUTH_LOGOUT');
                return null;
            }

            this.isAuthenticated = true;
            const primaryEmail = clerkUser.primaryEmailAddress?.emailAddress || '';
            const fullName =
                clerkUser.fullName ||
                [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(' ') ||
                primaryEmail.split('@')[0];
            const isVerified = clerkUser.primaryEmailAddress?.verification?.status === 'verified';

            if (!this.user) {
                this.user = {
                    id: null,
                    email: primaryEmail,
                    name: fullName,
                    is_verified: isVerified,
                    onboarding_completed: false,
                    settings: {},
                };
            }

            try {
                await this.fetchUser();
                await this.ensureExtensionToken();
            } catch (e) {
                console.warn('Failed to sync Clerk user with Memwyre backend:', e);
            }
            return this.user;
        },

        async getToken() {
            const storage = getStorage();
            if (typeof window !== 'undefined' && window.Clerk?.loaded && window.Clerk?.session) {
                try {
                    const freshToken = await window.Clerk.session.getToken();
                    if (freshToken) {
                        this.token = freshToken;
                        return freshToken;
                    }
                } catch (err) {
                    console.warn('Failed to fetch Clerk token:', err);
                }
            }
            return this.token || storage.getItem('token') || null;
        },

        async fetchUser() {
            const storage = getStorage();
            const clerkSignedIn = typeof window !== 'undefined' && !!window.Clerk?.session;
            if (!clerkSignedIn && !storage.getItem('token')) return null;

            const response = await api.get('/auth/verify');
            const userData = response.data || {};
            this.isAuthenticated = true;
            this.user = {
                id: userData.id ?? this.user?.id ?? null,
                email: userData.email ?? this.user?.email ?? '',
                name: userData.name ?? this.user?.name ?? '',
                is_verified: !!userData.is_verified,
                onboarding_completed: !!userData.onboarding_completed,
                settings: userData.settings ?? {},
            };
            storage.setItem('lastKnownUser', JSON.stringify(this.user));
            if (this.user.id) {
                migrateOnboardingLegacyState(storage, this.user.id);
                this.hasCompletedOnboarding =
                    this.user.onboarding_completed ||
                    readScopedBoolean(storage, this.user.id, 'completed', false);
            }
            return this.user;
        },

        async ensureExtensionToken() {
            const storage = getStorage();
            if (!this.isAuthenticated || !this.user?.is_verified) return;
            if (!this.extensionToken) {
                try {
                    const res = await api.post('/auth/extension-token');
                    if (res.data?.access_token) {
                        this.extensionToken = res.data.access_token;
                        storage.setItem('extensionToken', this.extensionToken);
                    }
                } catch (err) {
                    console.warn('Could not issue extension token:', err);
                    return;
                }
            }
            broadcastToExtension('MEMWYRE_AUTH_SUCCESS', this.extensionToken, null, this.user);
            attachRelayListener(this);
        },

        async logout() {
            const storage = getStorage();
            this.user = null;
            this.token = null;
            this.extensionToken = null;
            this.refreshToken = null;
            this.isAuthenticated = false;
            this.hasCompletedOnboarding = false;
            storage.removeItem('token');
            storage.removeItem('refreshToken');
            storage.removeItem('lastKnownUser');
            storage.removeItem('extensionToken');

            broadcastToExtension('MEMWYRE_AUTH_LOGOUT');

            if (typeof window !== 'undefined' && window.Clerk?.signOut) {
                try {
                    await window.Clerk.signOut();
                } catch (err) {
                    console.warn('Clerk signOut error:', err);
                }
            }
        },

        async completeOnboarding() {
            const storage = getStorage();
            this.hasCompletedOnboarding = true;
            if (this.user?.id) {
                writeScopedBoolean(storage, this.user.id, 'completed', true);
                try {
                    await api.patch('/user/settings', { onboarding_completed: true });
                    this.user.onboarding_completed = true;
                    storage.setItem('lastKnownUser', JSON.stringify(this.user));
                } catch (error) {
                    console.error('Failed to sync onboarding completion to backend', error);
                }
            }
        },
    },
});
