import './style.css'
import { createMemwyreApp } from './app'
import router from './router'
import { clerkPlugin } from '@clerk/vue'

import Toast from 'vue-toastification'
import 'vue-toastification/dist/index.css'

const { app } = createMemwyreApp()
const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
if (publishableKey) {
    app.use(clerkPlugin, {
        publishableKey,
        routerPush: (to) => router.push(to),
        routerReplace: (to) => router.replace(to),
        signInUrl: '/login',
        signUpUrl: '/signup',
        signInFallbackRedirectUrl: '/memories',
        signUpFallbackRedirectUrl: '/memories',
        appearance: {
            layout: {
                logoImageUrl: '/logo.png',
                logoPlacement: 'inside',
            },
        },
    })
}
app.use(Toast, {
    position: "bottom-right",
    timeout: 3000,
    toastClassName: "brain-vault-toast",
})

app.mount('#app')
