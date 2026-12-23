const fs = require('fs')
const path = require('path')
const vm = require('vm')

const should = require('should') // eslint-disable-line no-unused-vars

const uiPageHtmlPath = path.join(__dirname, '../../../nodes/config/ui_page.html')

function loadUiPageEditor (configNodes = [], initialValues = {}) {
    const html = fs.readFileSync(uiPageHtmlPath, 'utf8')
    const match = html.match(/<script type="text\/javascript">\s*([\s\S]*?)\s*<\/script>/)
    if (!match) {
        throw new Error('Could not find editor script in ui_page.html')
    }

    let registered = null
    const values = { ...initialValues }
    const handlers = {}
    const triggers = []

    const makeEl = (selector) => {
        const el = {
            length: selector in values ? 1 : 0,
            val (next) {
                if (arguments.length === 0) {
                    return values[selector]
                }
                values[selector] = next
                return el
            },
            on (event, fn) {
                handlers[selector] = handlers[selector] || {}
                handlers[selector][event] = handlers[selector][event] || []
                handlers[selector][event].push(fn)
                return el
            },
            trigger (event) {
                triggers.push({ selector, event })
                const list = handlers[selector]?.[event] || []
                list.forEach(fn => fn.call(el))
                return el
            },
            typedInput (arg) { return arg === 'value' ? '' : el },
            editableList (arg) { return arg === 'length' ? 0 : el },
            closest () { return el },
            text () { return el },
            prependTo () { return el },
            appendTo () { return el },
            append () { return el },
            addClass () { return el },
            toggleClass () { return el },
            attr () { return el },
            data () { return el },
            each () { return el },
            show () { return el },
            hide () { return el },
            toggle () { return el },
            prop () { return el },
            click () { return el }
        }
        return el
    }
    makeEl.parseHTML = (html) => html

    const RED = {
        _: (key) => key,
        nodes: {
            registerType (type, def) {
                if (type === 'ui-page') {
                    registered = def
                }
            },
            eachConfig (cb) {
                configNodes.forEach(cb)
            },
            node (id) {
                return configNodes.find(n => n.id === id)
            }
        }
    }

    const sandbox = {
        RED,
        $: makeEl,
        console,
        Set
    }
    vm.runInNewContext(match[1], sandbox, { filename: uiPageHtmlPath })
    if (!registered) {
        throw new Error('ui-page type was not registered')
    }
    return { def: registered, values, triggers, $: makeEl }
}

describe('ui-page editor path validation (#338)', function () {
    const existingPages = [
        { id: 'page-1', type: 'ui-page', ui: 'base-1', path: '/home' },
        { id: 'page-2', type: 'ui-page', ui: 'base-1', path: '/page2' },
        { id: 'page-other-ui', type: 'ui-page', ui: 'base-2', path: '/shared' },
        { id: 'base-1', type: 'ui-base', path: '/dashboard' }
    ]

    it('accepts a unique path on the same ui-base', function () {
        const { def } = loadUiPageEditor(existingPages)
        def.defaults.path.validate.call({ id: 'page-new', ui: 'base-1' }, '/unique').should.be.true()
    })

    it('rejects duplicate paths including normalized slash variants', function () {
        const nodes = [
            ...existingPages,
            { id: 'page-root', type: 'ui-page', ui: 'base-1', path: '' }
        ]
        const { def } = loadUiPageEditor(nodes)
        const ctx = { id: 'page-new', ui: 'base-1' }
        def.defaults.path.validate.call(ctx, '/home').should.be.false()
        def.defaults.path.validate.call(ctx, '/home/').should.be.false()
        def.defaults.path.validate.call(ctx, '//home').should.be.false()
        def.defaults.path.validate.call(ctx, ' /home// ').should.be.false()
        def.defaults.path.validate.call(ctx, '/').should.be.false()
        def.defaults.path.validate.call(ctx, '').should.be.false()
    })

    it('allows the same path on a different ui-base', function () {
        const { def } = loadUiPageEditor(existingPages)
        def.defaults.path.validate.call({ id: 'page-new', ui: 'base-1' }, '/shared').should.be.true()
    })

    it('allows editing a page without conflicting with its own path', function () {
        const { def } = loadUiPageEditor(existingPages)
        def.defaults.path.validate.call({ id: 'page-1', ui: 'base-1' }, '/home').should.be.true()
    })

    it('accepts uninitialized path value -1', function () {
        const { def } = loadUiPageEditor(existingPages)
        def.defaults.path.validate.call({ id: 'page-new', ui: 'base-1' }, -1).should.be.true()
    })

    it('generates the first unused /pageN path in oneditprepare', function () {
        const { def, values } = loadUiPageEditor(existingPages, {
            '#node-config-input-ui': 'base-1',
            '#node-config-input-path': ''
        })
        const page = { id: 'page-new', ui: 'base-1', path: -1, breakpoints: [], tabs: [] }
        def.oneditprepare.call(page)
        page.path.should.equal('/page1')
        values['#node-config-input-path'].should.equal('/page1')

        const nodesWithPage1 = [
            ...existingPages,
            { id: 'page-1b', type: 'ui-page', ui: 'base-1', path: '/page1' }
        ]
        const editor2 = loadUiPageEditor(nodesWithPage1, {
            '#node-config-input-ui': 'base-1',
            '#node-config-input-path': ''
        })
        const page2 = { id: 'page-new-2', ui: 'base-1', path: -1, breakpoints: [], tabs: [] }
        editor2.def.oneditprepare.call(page2)
        page2.path.should.equal('/page3')
        editor2.values['#node-config-input-path'].should.equal('/page3')
    })

    it('uses the live ui-base select value while editing and re-triggers path validation on ui change', function () {
        const { def, values, triggers, $ } = loadUiPageEditor(existingPages, {
            '#node-config-input-ui': 'base-1',
            '#node-config-input-path': '/shared'
        })
        const page = { id: 'page-new', ui: 'base-1', path: '/shared', breakpoints: [], tabs: [] }
        def.oneditprepare.call(page)

        // Live ui select is base-1, so /shared is unique on base-1
        def.defaults.path.validate.call(page, '/shared').should.be.true()

        // Switch live ui select to base-2 where /shared already exists
        values['#node-config-input-ui'] = 'base-2'
        $('#node-config-input-ui').trigger('change')
        triggers.should.containEql({ selector: '#node-config-input-path', event: 'change' })
        def.defaults.path.validate.call(page, '/shared').should.be.false()

        // Canceling clears editingPageId, reverting validation back to saved page.ui (base-1)
        def.oneditcancel.call(page)
        def.defaults.path.validate.call(page, '/shared').should.be.true()
    })

    it('clears editingPageId on oneditdelete so validation falls back to saved page.ui', function () {
        const { def, values } = loadUiPageEditor(existingPages, {
            '#node-config-input-ui': 'base-2',
            '#node-config-input-path': '/shared'
        })
        const page = { id: 'page-new', ui: 'base-1', path: '/shared', breakpoints: [], tabs: [] }
        def.oneditprepare.call(page)

        def.defaults.path.validate.call(page, '/shared').should.be.false()

        values['#node-config-input-ui'] = 'base-2'
        def.oneditdelete.call(page)
        def.defaults.path.validate.call(page, '/shared').should.be.true()
    })
})
