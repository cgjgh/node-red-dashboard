import { createRouter, createWebHistory } from 'vue-router'

import store from './store/index.mjs'
import { resolveDisabledPageNavigation } from './util/page-routing.js'

const routes = [
    {
        name: 'DebugView',
        route: '/dashboard/_debug'
    }
]

const router = createRouter({
    history: createWebHistory(),
    routes
})

router.beforeEach((to, from, next) => {
    const decision = resolveDisabledPageNavigation(to, from, store.state.ui.pages)
    if (!decision.allow) {
        if (decision.redirect) {
            return next(decision.redirect)
        }
        return next(false)
    }
    if (to.meta.title) {
        document.title = to.meta.title
    } else {
        document.title = 'FlowFuse Dashboard'
    }
    next()
})

export default router
