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

function loadSidebarHelpers ({ workspaces = {}, subflows = {} } = {}) {
    const html = fs.readFileSync(uiBaseHtmlPath, 'utf8')
    const isNodeLockedSrc = extractFunction(html, 'isNodeLocked')
    const updateItemOrderSrc = extractFunction(html, 'updateItemOrder')
    const findSubflowOrderEnvSrc = extractFunction(html, 'findSubflowOrderEnv')
    const migrateSubflowOrderEnvSrc = extractFunction(html, 'migrateSubflowOrderEnv')

    const RED = {
        _db2debug: false,
        nodes: {
            workspace: (id) => workspaces[id],
            subflow: (id) => subflows[id]
        }
    }

    const sandbox = { RED, SUBFLOW_ORDER_ENV: 'DB2_SF_ORDER', console, exports: {} }
    vm.runInNewContext(`
        ${findSubflowOrderEnvSrc}
        ${migrateSubflowOrderEnvSrc}
        ${isNodeLockedSrc}
        ${updateItemOrderSrc}
        exports.isNodeLocked = isNodeLocked
        exports.updateItemOrder = updateItemOrder
    `, sandbox, { filename: uiBaseHtmlPath })
    return sandbox.exports
}

function makeLockedProxy (rawNode, { workspaces = {}, subflows = {} } = {}) {
    // Matches Node-RED's locked-node Proxy trap in @node-red/editor-client/public/red/red.js
    return new Proxy(rawNode, {
        set (target, prop, value) {
            if (target.z && (workspaces[target.z]?.locked || subflows[target.z]?.locked)) {
                if (
                    target._def?.defaults?.[prop] ||
                    prop === 'z' ||
                    prop === 'l' ||
                    prop === 'd' ||
                    (prop === 'changed' && (!!target.changed) !== (!!value))
                ) {
                    throw new Error(`Cannot modified property '${prop}' of locked object '${target.type}:${target.id}'`)
                }
            }
            target[prop] = value
            return true
        }
    })
}

function makeEditableListItems (dbItems) {
    const elements = dbItems.map((dbItem) => ({
        data: (key) => (key === 'data' ? dbItem : undefined)
    }))
    return {
        each: (fn) => elements.forEach((el, i) => fn(i, el))
    }
}

describe('ui-base sidebar locked flow handling (#2123)', function () {
    const workspaces = {
        'tab-locked': { id: 'tab-locked', locked: true },
        'tab-open': { id: 'tab-open', locked: false }
    }
    const subflows = {
        'sf-locked': { id: 'sf-locked', locked: true },
        'sf-open': { id: 'sf-open', locked: false }
    }

    it('detects locked nodes, workspaces, and subflows while ignoring unlocked and global nodes', function () {
        const { isNodeLocked } = loadSidebarHelpers({ workspaces, subflows })

        assert.equal(isNodeLocked(null), false)
        assert.equal(isNodeLocked({ id: 'g1' }), false)
        assert.equal(isNodeLocked({ id: 'n1', z: 'tab-open' }), false)
        assert.equal(isNodeLocked({ id: 'n2', z: 'sf-open' }), false)
        assert.equal(isNodeLocked({ id: 'n3', locked: true }), true)
        assert.equal(isNodeLocked({ id: 'n4', z: 'tab-locked' }), true)
        assert.equal(isNodeLocked({ id: 'n5', z: 'sf-locked' }), true)
    })

    it('skips locked widgets in updateItemOrder without throwing and still reorders unlocked widgets', function () {
        const { updateItemOrder } = loadSidebarHelpers({ workspaces, subflows })

        const lockedRaw = {
            id: 'c69797d9862c0403',
            type: 'ui-text',
            z: 'tab-locked',
            order: 5,
            dirty: false,
            changed: false,
            _def: { defaults: { order: { value: 0 } } }
        }
        const lockedNode = makeLockedProxy(lockedRaw, { workspaces, subflows })
        const unlockedNode = {
            id: 'unlocked-1',
            type: 'ui-text',
            z: 'tab-open',
            order: 9,
            dirty: false,
            changed: false,
            _def: { defaults: { order: { value: 0 } } }
        }

        const items = makeEditableListItems([
            { node: lockedNode, order: 5, isSubflowInstance: false },
            { node: unlockedNode, order: 9, isSubflowInstance: false }
        ])
        const events = []

        assert.doesNotThrow(() => updateItemOrder(items, events))

        // Locked node must remain untouched and emit no history event
        assert.equal(lockedRaw.order, 5)
        assert.equal(lockedRaw.dirty, false)
        assert.equal(lockedRaw.changed, false)

        // Unlocked node should still be updated to its list position (i + 1 = 2)
        assert.equal(unlockedNode.order, 2)
        assert.equal(unlockedNode.dirty, true)
        assert.equal(unlockedNode.changed, true)
        assert.equal(events.length, 1)
        assert.equal(events[0].node.id, 'unlocked-1')
        assert.deepEqual(structuredClone(events[0].changes), { order: 9 })
    })
})
