const fs = require('fs')
const path = require('path')

const should = require('should') // eslint-disable-line no-unused-vars

const { getFirstEnabledPage, resolveDisabledPageNavigation } = require('../../ui/src/util/page-routing.js')

describe('disabled page routing (#1250)', function () {
    describe('getFirstEnabledPage', function () {
        it('returns null when pages are missing or all disabled', function () {
            should(getFirstEnabledPage(null)).be.null()
            should(getFirstEnabledPage({})).be.null()
            should(getFirstEnabledPage({
                a: { id: 'a', type: 'ui-page', order: 1, disabled: true, route: { path: '/dashboard/a' } },
                link: { id: 'link', type: 'ui-link', order: 2, disabled: false }
            })).be.null()
        })

        it('skips disabled pages and ui-link entries and prefers visible pages', function () {
            const pages = {
                disabled: { id: 'disabled', type: 'ui-page', order: 0, disabled: true, visible: true, route: { path: '/dashboard/disabled' } },
                link: { id: 'link', type: 'ui-link', order: 1, disabled: false, visible: true },
                hidden: { id: 'hidden', type: 'ui-page', order: 2, disabled: false, visible: false, route: { path: '/dashboard/hidden' } },
                visible: { id: 'visible', type: 'ui-page', order: 3, disabled: false, visible: true, route: { path: '/dashboard/visible' } }
            }
            getFirstEnabledPage(pages).id.should.equal('visible')
        })

        it('falls back to a hidden enabled page when no visible enabled pages exist', function () {
            const pages = {
                a: { id: 'a', type: 'ui-page', order: 1, disabled: true, visible: true, route: { path: '/dashboard/a' } },
                b: { id: 'b', type: 'ui-page', order: 2, disabled: false, visible: false, route: { path: '/dashboard/b' } }
            }
            getFirstEnabledPage(pages).id.should.equal('b')
        })
    })

    describe('resolveDisabledPageNavigation', function () {
        const pages = {
            home: { id: 'home', type: 'ui-page', order: 1, disabled: false, visible: true, route: { path: '/dashboard/home' } },
            hidden: { id: 'hidden', type: 'ui-page', order: 2, disabled: false, visible: false, route: { path: '/dashboard/hidden' } },
            admin: { id: 'admin', type: 'ui-page', order: 3, disabled: true, visible: false, route: { path: '/dashboard/admin' } }
        }

        it('allows routing to enabled visible and enabled hidden pages', function () {
            resolveDisabledPageNavigation({ meta: { id: 'home' } }, { matched: [] }, pages).should.deepEqual({ allow: true })
            resolveDisabledPageNavigation({ meta: { id: 'hidden' } }, { matched: [] }, pages).should.deepEqual({ allow: true })
        })

        it('redirects direct initial load of a disabled page to the first enabled page', function () {
            resolveDisabledPageNavigation({ meta: { id: 'admin' } }, { matched: [] }, pages)
                .should.deepEqual({ allow: false, redirect: '/dashboard/home' })
        })

        it('aborts in-app navigation from an active enabled page to a disabled page', function () {
            resolveDisabledPageNavigation(
                { meta: { id: 'admin' } },
                { matched: [{}], meta: { id: 'home' } },
                pages
            ).should.deepEqual({ allow: false })
        })

        it('redirects when navigating to a disabled page from a page that is also disabled', function () {
            const updatedPages = {
                ...pages,
                home: { ...pages.home, disabled: true }
            }
            resolveDisabledPageNavigation(
                { meta: { id: 'admin' } },
                { matched: [{}], meta: { id: 'home' } },
                updatedPages
            ).should.deepEqual({ allow: false, redirect: '/dashboard/hidden' })
        })

        it('blocks navigation without redirect when all pages are disabled', function () {
            const allDisabled = {
                admin: { id: 'admin', type: 'ui-page', order: 1, disabled: true, route: { path: '/dashboard/admin' } }
            }
            resolveDisabledPageNavigation({ meta: { id: 'admin' } }, { matched: [] }, allDisabled)
                .should.deepEqual({ allow: false })
        })
    })

    describe('router and App.vue wiring', function () {
        it('guards navigation in router.mjs using resolveDisabledPageNavigation', function () {
            const routerSrc = fs.readFileSync(path.join(__dirname, '../../ui/src/router.mjs'), 'utf8')
            routerSrc.should.containEql("import { resolveDisabledPageNavigation } from './util/page-routing.js'")
            routerSrc.should.containEql('resolveDisabledPageNavigation(to, from, store.state.ui.pages)')
        })

        it('commits ui/pages before calling this.$router.push in App.vue', function () {
            const appSrc = fs.readFileSync(path.join(__dirname, '../../ui/src/App.vue'), 'utf8')
            const commitIdx = appSrc.indexOf("this.$store.commit('ui/pages', payload.pages)")
            const pushIdx = appSrc.indexOf('this.$router.push(this.$route.fullPath)')
            commitIdx.should.be.above(-1)
            pushIdx.should.be.above(commitIdx)
        })
    })
})
