const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const { parse, compileTemplate } = require('@vue/compiler-sfc')
const Vue = require('vue')
const { renderToString } = require('vue/server-renderer')

const baselinePath = path.join(__dirname, '../../ui/src/layouts/Baseline.vue')

function loadBaselineRender () {
    const source = fs.readFileSync(baselinePath, 'utf8')
    const { descriptor } = parse(source)
    const compiled = compileTemplate({
        source: descriptor.template.content,
        filename: 'Baseline.vue',
        id: 'baseline-nav-drawer-test'
    })
    assert.deepEqual(compiled.errors, [])

    const code = compiled.code
        .replace(/import\s+\{([^}]+)\}\s+from\s+"vue"/g, (_, names) => `const {${names.replace(/\bas\b/g, ':')}} = Vue`)
        .replace('export function render', 'return function render')
    // eslint-disable-next-line no-new-func
    return new Function('Vue', code)(Vue)
}

const passThrough = (tag) => ({
    setup (_, { attrs, slots }) {
        return () => Vue.h(tag, attrs, slots.default ? slots.default() : [])
    }
})

describe('Baseline navigation drawer visibility (#1948)', function () {
    const render = loadBaselineRender()

    async function renderBaseline (effectiveNavigationStyle) {
        const app = Vue.createSSRApp({
            data () {
                return {
                    density: 'default',
                    customThemeDefinitions: {},
                    appBarStyle: 'default',
                    navPosition: 'absolute',
                    effectiveNavigationStyle,
                    dashboard: { headerContent: 'page' },
                    pageTitle: 'Home',
                    editMode: false,
                    drawer: false,
                    rail: false,
                    orderedPages: [],
                    showOnlyIcons: false,
                    uiWidgets: [],
                    alert: { showCountdown: false, displayTime: 0, allowDismiss: false },
                    isDevelopment: false
                }
            },
            methods: {
                handleNavigationClick () {},
                getPageLabel: (p) => p.name,
                opensInNewTab: () => false,
                closeNavigationDrawer () {},
                subscribeAlerts () {}
            },
            render
        })
        app.component('VApp', passThrough('div'))
        app.component('VAppBar', {
            setup (_, { slots }) {
                return () => Vue.h('header', {}, [
                    slots.prepend ? slots.prepend() : null,
                    slots.default ? slots.default() : null,
                    slots.append ? slots.append() : null
                ])
            }
        })
        app.component('VAppBarNavIcon', {
            setup () {
                return () => Vue.h('button', { 'data-el': 'nav-icon' })
            }
        })
        app.component('VAppBarTitle', passThrough('div'))
        app.component('VMain', passThrough('main'))
        app.component('VNavigationDrawer', {
            inheritAttrs: true,
            setup (_, { attrs, slots }) {
                return () => Vue.h('nav', attrs, slots.default ? slots.default() : [])
            }
        })
        app.component('VList', passThrough('ul'))
        app.component('VTooltip', passThrough('div'))
        app.component('VListItem', passThrough('li'))
        app.component('VIcon', passThrough('i'))
        app.component('UiNotification', passThrough('div'))
        return renderToString(app)
    }

    for (const style of ['none', 'hidden']) {
        it(`does not mount nav-drawer or nav-icon when effectiveNavigationStyle is '${style}'`, async function () {
            const html = await renderBaseline(style)
            assert.doesNotMatch(html, /data-el="nav-drawer"/)
            assert.doesNotMatch(html, /data-el="nav-icon"/)
        })
    }

    for (const style of ['default', 'fixed', 'icon', 'temporary']) {
        it(`mounts nav-drawer when effectiveNavigationStyle is '${style}'`, async function () {
            const html = await renderBaseline(style)
            assert.match(html, /data-el="nav-drawer"/)
            if (style === 'fixed') {
                assert.doesNotMatch(html, /data-el="nav-icon"/)
            } else {
                assert.match(html, /data-el="nav-icon"/)
            }
        })
    }
})
