const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const uiBaseHtmlPath = path.join(__dirname, '../../../nodes/config/ui_base.html')

function extractFunction (source, name) {
    const marker = `function ${name} (`
    const start = source.indexOf(marker)
    assert.ok(start !== -1, `Expected to find ${marker} in ui_base.html`)
    let depth = 0
    let inBody = false
    for (let i = start; i < source.length; i++) {
        if (source[i] === '{') {
            depth++
            inBody = true
        } else if (source[i] === '}') {
            depth--
            if (inBody && depth === 0) {
                return source.slice(start, i + 1)
            }
        }
    }
    throw new Error(`Could not find closing brace for ${name}`)
}

function loadRefreshHelper ({ initialScroll = 420, throwOnBuild = false } = {}) {
    const html = fs.readFileSync(uiBaseHtmlPath, 'utf8')
    const fnSrc = extractFunction(html, 'refreshSidebarEditors')

    let currentScroll = initialScroll
    const calls = []

    const sidebar = {
        scrollTop (...args) {
            if (args.length === 0) {
                calls.push(['scrollTop:get', currentScroll])
                return currentScroll
            }
            currentScroll = args[0]
            calls.push(['scrollTop:set', args[0]])
        }
    }
    const $ = (selector) => ({
        length: 1,
        empty () {
            // Mimic browser collapsing container height to 0 and resetting scrollTop
            currentScroll = 0
            calls.push(['empty', selector])
        }
    })
    const RED = { _db2debug: false }
    const state = {
        refreshBusy: false,
        layoutDisplayLevel: 2
    }

    const sandbox = {
        RED,
        $,
        sidebar,
        state,
        buildLayoutOrderEditor: () => {
            calls.push(['buildLayoutOrderEditor'])
            if (throwOnBuild) {
                throw new Error('boom')
            }
        },
        buildThemesEditor: () => calls.push(['buildThemesEditor']),
        updateLayoutVisibility: (level) => calls.push(['updateLayoutVisibility', level]),
        console,
        exports: {}
    }
    vm.runInNewContext(
        `
        let refreshBusy = state.refreshBusy
        const layoutDisplayLevel = state.layoutDisplayLevel
        ${fnSrc}
        exports.run = () => {
            try {
                refreshSidebarEditors()
            } finally {
                state.refreshBusy = refreshBusy
            }
        }
        `,
        sandbox,
        { filename: uiBaseHtmlPath }
    )
    const refreshSidebarEditors = sandbox.exports.run

    return {
        refreshSidebarEditors,
        calls,
        state,
        getScroll: () => currentScroll
    }
}

describe('ui-base sidebar scroll preservation (#1921)', function () {
    it('saves scrollTop before emptying and restores it after updateLayoutVisibility', function () {
        const { refreshSidebarEditors, calls, state, getScroll } = loadRefreshHelper({ initialScroll: 420 })

        refreshSidebarEditors()

        assert.equal(getScroll(), 420)
        assert.equal(state.refreshBusy, false)
        assert.deepEqual(calls, [
            ['scrollTop:get', 420],
            ['empty', '.nrdb2-layout-order-editor'],
            ['empty', '.nrdb2-themes-editor'],
            ['buildLayoutOrderEditor'],
            ['buildThemesEditor'],
            ['updateLayoutVisibility', 2],
            ['scrollTop:set', 420]
        ])
    })

    it('resets refreshBusy in finally even if rebuilding throws', function () {
        const { refreshSidebarEditors, state } = loadRefreshHelper({ initialScroll: 300, throwOnBuild: true })

        assert.throws(() => refreshSidebarEditors(), /boom/)
        assert.equal(state.refreshBusy, false)
    })
})
