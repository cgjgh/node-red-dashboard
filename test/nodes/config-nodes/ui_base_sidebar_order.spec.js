const fs = require('fs')
const path = require('path')
const vm = require('vm')

const should = require('should')

function loadSidebarHarness (initialConfigs, initialNodes) {
    const html = fs.readFileSync(path.join(__dirname, '../../../nodes/config/ui_base.html'), 'utf8')
    const start = html.indexOf('(function () {')
    const end = html.indexOf('\n})()\n</script>')
    if (start === -1 || end === -1) {
        throw new Error('Could not locate ui_base.html sidebar script block')
    }
    const iife = html.slice(start, end + 5)

    const configs = initialConfigs.map(n => ({ ...n }))
    const nodes = initialNodes.map(n => ({ ...n }))
    const history = []
    const dirtyCalls = []
    let dirtyState = false
    let nextId = 1
    let sidebarTab = null
    let registeredBaseDef = null
    const lists = []
    const byClass = {}

    function makeEl (tag = 'div', attrs = {}) {
        const classes = new Set((attrs.class || '').split(/\s+/).filter(Boolean))
        const children = []
        const dataStore = {}
        const handlers = {}
        const props = {}
        let listState = null

        const el = {
            tag,
            attrs: { ...attrs },
            _classes: classes,
            _children: children,
            _data: dataStore,
            _handlers: handlers,
            _listState: () => listState,
            length: 1,
            appendTo (parent) {
                if (parent?._children) {
                    parent._children.push(el)
                }
                return el
            },
            append (...args) {
                args.forEach(a => {
                    if (a && typeof a === 'object' && a._children) {
                        children.push(a)
                    }
                })
                return el
            },
            prependTo (parent) {
                if (parent?._children) {
                    parent._children.unshift(el)
                }
                return el
            },
            empty () {
                children.length = 0
                return el
            },
            addClass (cls) {
                String(cls || '').split(/\s+/).filter(Boolean).forEach(c => {
                    classes.add(c)
                    byClass[c] = byClass[c] || []
                    if (!byClass[c].includes(el)) {
                        byClass[c].push(el)
                    }
                })
                return el
            },
            removeClass (cls) {
                String(cls || '').split(/\s+/).filter(Boolean).forEach(c => classes.delete(c))
                return el
            },
            hasClass (cls) {
                return classes.has(cls)
            },
            attr (k, v) {
                if (v === undefined) {
                    return el.attrs[k]
                }
                el.attrs[k] = v
                return el
            },
            prop (k, v) {
                if (v === undefined) {
                    return props[k]
                }
                props[k] = v
                return el
            },
            css () { return el },
            text () { return el },
            html () { return el },
            val () { return '' },
            show () { return el },
            hide () { return el },
            closest () { return makeEl() },
            parent () { return makeEl() },
            find () { return makeEl() },
            children () { return makeListWrapper(children) },
            first () { return children[0] || makeEl() },
            last () { return children[children.length - 1] || makeEl() },
            scrollTop () { return 0 },
            data (k, v) {
                if (v === undefined) {
                    return dataStore[k]
                }
                dataStore[k] = v
                return el
            },
            on (evt, fn) {
                handlers[evt] = handlers[evt] || []
                handlers[evt].push(fn)
                return el
            },
            click (fn) {
                if (fn) {
                    return el.on('click', fn)
                }
                return el.trigger('click')
            },
            trigger (evt) {
                const event = {
                    preventDefault () {},
                    stopPropagation () {}
                }
                ;(handlers[evt] || []).forEach(fn => fn.call(el, event))
                return el
            },
            each (fn) {
                fn.call(el, 0, el)
                return el
            },
            editableList (arg1, arg2) {
                if (typeof arg1 === 'object') {
                    listState = {
                        opts: arg1,
                        items: []
                    }
                    lists.push({ el, className: el.attrs.class, state: listState })
                    return el
                }
                if (arg1 === 'items') {
                    return makeListWrapper(listState ? listState.items : [])
                }
                if (arg1 === 'addItem') {
                    const itemData = arg2 === undefined ? {} : arg2
                    const itemContainer = makeEl('li')
                    itemContainer.data('data', itemData)
                    listState.items.push(itemContainer)
                    listState.opts.addItem(itemContainer, listState.items.length - 1, itemData)
                    return el
                }
                if (arg1 === 'addItems') {
                    const itemsToAdd = arg2 || []
                    itemsToAdd.forEach(item => el.editableList('addItem', item))
                    return el
                }
                return el
            },
            treeList () { return el }
        }

        el.addClass(attrs.class)
        return el
    }

    function makeListWrapper (arr) {
        return {
            length: arr.length,
            each (fn) {
                arr.forEach((item, i) => fn.call(item, i, item))
            },
            children () { return makeListWrapper([]) },
            removeClass () { return this },
            addClass () { return this },
            hide () { return this },
            show () { return this },
            on () { return this },
            first () { return arr[0] || makeEl() },
            find () { return makeListWrapper([]) },
            trigger () { return this },
            empty () { return this },
            attr () { return '' }
        }
    }

    const $ = function (selectorOrHtml) {
        if (typeof selectorOrHtml === 'object' && selectorOrHtml !== null) {
            return selectorOrHtml
        }
        const str = String(selectorOrHtml || '')
        if (str.startsWith('<')) {
            const attrs = arguments[1] || {}
            const classMatch = str.match(/class="([^"]+)"/)
            if (classMatch && !attrs.class) {
                attrs.class = classMatch[1]
            }
            return makeEl('div', attrs)
        }
        if (str.startsWith('.')) {
            const cls = str.slice(1).split(/\s+/)[0]
            const found = byClass[cls] || []
            const wrapper = {
                length: found.length,
                empty () { found.forEach(e => e.empty()); return wrapper },
                hide () { return wrapper },
                show () { return wrapper },
                each (fn) { found.forEach((e, i) => fn.call(e, i, e)); return wrapper },
                children () { return makeListWrapper([]) },
                parent () { return wrapper },
                prev () { return wrapper },
                find () { return wrapper },
                siblings () { return wrapper },
                addClass () { return wrapper },
                removeClass () { return wrapper },
                css () { return wrapper },
                slideUp () { return wrapper },
                slideDown () { return wrapper },
                map () { return makeListWrapper([]) }
            }
            return wrapper
        }
        return makeEl('div')
    }
    $.widget = function () {}
    $.fn = {}

    const allNodes = () => [...configs, ...nodes]
    const RED = {
        _: (k) => k,
        settings: { httpNodeRoot: '/' },
        nodes: {
            registerType (type, def) {
                if (type === 'ui-base') {
                    registeredBaseDef = def
                }
            },
            getType (type) {
                return {
                    defaults: {
                        name: { value: '' },
                        order: { value: 0 },
                        path: { value: '' }
                    }
                }
            },
            id () { return 'new-' + (nextId++) },
            node (id) { return allNodes().find(n => n.id === id) || null },
            workspace () { return null },
            subflow () { return null },
            eachConfig (cb) { configs.forEach(cb) },
            eachNode (cb) { nodes.forEach(cb) },
            add (n) {
                if (['ui-page', 'ui-link', 'ui-group', 'ui-theme', 'ui-base', 'ui-spacer'].includes(n.type)) {
                    configs.push(n)
                } else {
                    nodes.push(n)
                }
            },
            remove (id) {
                const ci = configs.findIndex(n => n.id === id)
                if (ci >= 0) { configs.splice(ci, 1) }
            },
            dirty (val) {
                if (val === undefined) {
                    return dirtyState
                }
                dirtyCalls.push(val)
                dirtyState = val
                return dirtyState
            },
            registry: { getNodeTypes: () => [] }
        },
        editor: {
            validateNode () {},
            editConfig () {},
            edit () {}
        },
        popover: { tooltip () {} },
        plugins: { getPluginsByType: () => [] },
        events: { on () {} },
        sidebar: {
            addTab (tab) { sidebarTab = tab },
            show () {},
            config: { refresh () {} }
        },
        actions: { add () {} },
        utils: {
            getNodeLabel: (n) => n.name || n.id,
            getNodeColor: () => '#fff',
            getNodeIcon: () => 'font-awesome/fa-cube'
        },
        history: {
            push (ev) { history.push(ev) }
        },
        view: { redraw () {} }
    }

    const doc = {
        styleSheets: [{ cssRules: [], insertRule () {} }],
        body: makeEl('body')
    }
    const win = {}

    vm.runInNewContext(iife, { RED, $, document: doc, window: win, console, setTimeout, clearTimeout }, { filename: path.join(__dirname, '../../../nodes/config/ui_base.html') })

    return {
        openSidebar () {
            registeredBaseDef.onpaletteadd()
            sidebarTab.onchange()
        },
        configs,
        nodes,
        history,
        dirtyCalls,
        lists
    }
}

describe('ui-base sidebar layout ordering (#1994)', function () {
    function createGapFixture () {
        const configs = [
            { id: 'base-1', type: 'ui-base', name: 'Dash', path: '/dashboard', includeClientData: true, acceptsClientConfig: [] },
            {
                id: 'theme-1',
                type: 'ui-theme',
                name: 'Default',
                users: [],
                colors: { surface: '#fff', primary: '#0094ce', bgPage: '#eee', groupBg: '#fff', groupOutline: '#ccc' }
            },
            // Simulate page 1 having been deleted and deployed, leaving orders 2 and 3
            { id: 'page-2', type: 'ui-page', name: 'Page 2', ui: 'base-1', theme: 'theme-1', layout: 'grid', order: 2 },
            { id: 'page-3', type: 'ui-page', name: 'Page 3', ui: 'base-1', theme: 'theme-1', layout: 'grid', order: 3 },
            { id: 'group-2', type: 'ui-group', name: 'Group 2', page: 'page-2', order: 2 },
            { id: 'group-3', type: 'ui-group', name: 'Group 3', page: 'page-2', order: 3 }
        ]
        const nodes = [
            { id: 'w-2', type: 'ui-text', name: 'Text 2', group: 'group-2', order: 2 },
            { id: 'w-3', type: 'ui-text', name: 'Text 3', group: 'group-2', order: 3 }
        ]
        return { configs, nodes }
    }

    it('does not rewrite orders or dirty the workspace when rendering the sidebar', function () {
        const { configs, nodes } = createGapFixture()
        const harness = loadSidebarHarness(configs, nodes)

        harness.openSidebar()

        const byId = (id) => [...harness.configs, ...harness.nodes].find(n => n.id === id)
        byId('page-2').order.should.equal(2)
        byId('page-3').order.should.equal(3)
        byId('group-2').order.should.equal(2)
        byId('group-3').order.should.equal(3)
        byId('w-2').order.should.equal(2)
        byId('w-3').order.should.equal(3)

        harness.configs.forEach(n => should(n.dirty).not.equal(true))
        harness.nodes.forEach(n => should(n.dirty).not.equal(true))
        harness.history.should.have.length(0)
        harness.dirtyCalls.should.have.length(0)
    })

    it('still normalizes order and records history when adding an item after render', function () {
        const { configs, nodes } = createGapFixture()
        const harness = loadSidebarHarness(configs, nodes)

        harness.openSidebar()

        const pagesList = harness.lists.find(l => l.className === 'nrdb2-sb-pages-list')
        const groupsList = harness.lists.find(l => l.className === 'nrdb2-sb-group-list' && l.el.attrs['data-page'] === 'page-2')
        const widgetsList = harness.lists.find(l => l.className === 'nrdb2-sb-widget-list')

        pagesList.el.editableList('addItem')
        groupsList.el.editableList('addItem')
        widgetsList.el.editableList('addItem', {
            id: 'w-new',
            type: 'ui-spacer',
            node: { id: 'w-new', type: 'ui-spacer', group: 'group-2', order: 9 }
        })

        const byId = (id) => [...harness.configs, ...harness.nodes].find(n => n.id === id)
        byId('page-2').order.should.equal(1)
        byId('page-3').order.should.equal(2)
        byId('group-2').order.should.equal(1)
        byId('group-3').order.should.equal(2)
        byId('w-2').order.should.equal(1)
        byId('w-3').order.should.equal(2)
        harness.history.length.should.be.above(0)
        harness.dirtyCalls.should.containEql(true)
    })

    it('still updates order, marks dirty and records history on sortItems', function () {
        const { configs, nodes } = createGapFixture()
        const harness = loadSidebarHarness(configs, nodes)

        harness.openSidebar()

        const pagesList = harness.lists.find(l => l.className === 'nrdb2-sb-pages-list')
        const reordered = [...pagesList.state.items].reverse()
        const wrapper = {
            each (fn) {
                reordered.forEach((item, i) => fn.call(item, i, item))
            }
        }
        pagesList.state.opts.sortItems(wrapper)

        const byId = (id) => harness.configs.find(n => n.id === id)
        byId('page-3').order.should.equal(1)
        byId('page-2').order.should.equal(2)
        byId('page-3').dirty.should.equal(true)
        should(byId('page-2').dirty).not.equal(true)
        harness.history.should.have.length(1)
        harness.dirtyCalls.should.eql([true])
    })
})
