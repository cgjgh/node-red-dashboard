const fs = require('fs')
const path = require('path')
const vm = require('vm')

const should = require('should')

function loadCheckDuplicateUiBases (RED) {
    const uiBasePath = path.join(__dirname, '../../../nodes/config/ui_base.html')
    const html = fs.readFileSync(uiBasePath, 'utf8')
    const helperIdx = html.indexOf('    function isEnvVarReference (')
    const fnIdx = html.indexOf('    function checkDuplicateUiBases () {')
    const end = html.indexOf('\n    function getDefaultBase ()')
    if (fnIdx === -1 || end === -1) {
        throw new Error('Could not locate checkDuplicateUiBases in ui_base.html')
    }
    const start = (helperIdx !== -1 && helperIdx < fnIdx) ? helperIdx : fnIdx
    const fnSrc = html.slice(start, end)
    const sandbox = { RED, console, exports: {} }
    vm.runInNewContext(`${fnSrc}\nexports.checkDuplicateUiBases = checkDuplicateUiBases`, sandbox, { filename: uiBasePath })
    return sandbox.exports.checkDuplicateUiBases
}

function createHarness (configs, nodes = []) {
    const removed = []
    let dirty = false
    const RED = {
        nodes: {
            eachConfig (cb) { configs.slice().forEach(cb) },
            eachNode (cb) { nodes.slice().forEach(cb) },
            remove (id) {
                removed.push(id)
                const idx = configs.findIndex(n => n.id === id)
                if (idx >= 0) { configs.splice(idx, 1) }
            },
            dirty (val) {
                if (val === undefined) { return dirty }
                dirty = val
                return dirty
            }
        }
    }
    return {
        run: loadCheckDuplicateUiBases(RED),
        removed,
        configs,
        nodes,
        isDirty: () => dirty
    }
}

describe('checkDuplicateUiBases acceptsClientConfig merging (#884)', function () {
    it('merges extra acceptsClientConfig entries from a duplicate ui-base without duplicates', function () {
        const kept = { id: 'b1', type: 'ui-base', acceptsClientConfig: ['ui-notification', 'ui-control'] }
        const dup = { id: 'b2', type: 'ui-base', acceptsClientConfig: ['ui-notification', 'ui-control', 'ui-dropdown'] }
        const page = { id: 'p1', type: 'ui-page', ui: 'b2' }
        const harness = createHarness([kept, dup, page])

        harness.run()

        harness.removed.should.eql(['b2'])
        Array.from(kept.acceptsClientConfig).should.eql(['ui-notification', 'ui-control', 'ui-dropdown'])
        kept.dirty.should.equal(true)
        kept.changed.should.equal(true)
        page.ui.should.equal('b1')
        harness.isDirty().should.equal(true)
    })

    it('does not duplicate entries or mark kept ui-base dirty when all entries are already present', function () {
        const kept = { id: 'b1', type: 'ui-base', acceptsClientConfig: ['ui-notification', 'ui-control', 'ui-dropdown'] }
        const dup = { id: 'b2', type: 'ui-base', acceptsClientConfig: ['ui-notification', 'ui-dropdown'] }
        const harness = createHarness([kept, dup])

        harness.run()

        harness.removed.should.eql(['b2'])
        Array.from(kept.acceptsClientConfig).should.eql(['ui-notification', 'ui-control', 'ui-dropdown'])
        should(kept.dirty).be.undefined()
        should(kept.changed).be.undefined()
    })

    it('preserves an explicitly empty acceptsClientConfig array and adds only imported entries', function () {
        const kept = { id: 'b1', type: 'ui-base', acceptsClientConfig: [] }
        const dup = { id: 'b2', type: 'ui-base', acceptsClientConfig: ['ui-dropdown'] }
        const harness = createHarness([kept, dup])

        harness.run()

        harness.removed.should.eql(['b2'])
        Array.from(kept.acceptsClientConfig).should.eql(['ui-dropdown'])
        kept.dirty.should.equal(true)
        kept.changed.should.equal(true)
    })

    it('retains default entries when the kept legacy ui-base has undefined acceptsClientConfig', function () {
        const kept = { id: 'b1', type: 'ui-base' }
        const dup = { id: 'b2', type: 'ui-base', acceptsClientConfig: ['ui-dropdown'] }
        const harness = createHarness([kept, dup])

        harness.run()

        harness.removed.should.eql(['b2'])
        Array.from(kept.acceptsClientConfig).should.eql(['ui-notification', 'ui-control', 'ui-dropdown'])
        kept.dirty.should.equal(true)
        kept.changed.should.equal(true)
    })

    it('collates unique entries from three ui-base nodes into the oldest one', function () {
        const b1 = { id: 'b1', type: 'ui-base', acceptsClientConfig: ['ui-notification'] }
        const b2 = { id: 'b2', type: 'ui-base', acceptsClientConfig: ['ui-control', 'ui-button'] }
        const b3 = { id: 'b3', type: 'ui-base', acceptsClientConfig: ['ui-dropdown', 'ui-button'] }
        const harness = createHarness([b1, b2, b3])

        harness.run()

        harness.removed.should.eql(['b3', 'b2'])
        Array.from(b1.acceptsClientConfig).should.containDeep(['ui-notification', 'ui-control', 'ui-button', 'ui-dropdown'])
        Array.from(b1.acceptsClientConfig).should.have.length(4)
        b1.dirty.should.equal(true)
        b1.changed.should.equal(true)
    })
})
