/* eslint-disable no-template-curly-in-string */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const helper = require('node-red-node-test-helper')
const should = require('should')

const { testData1 } = require('../fixtures/index.js')

const testFlow1 = testData1.flows
const nodeImports = testData1.getImports(null, ['ui_template'])
const uiBaseHtmlPath = path.join(__dirname, '../../../nodes/config/ui_base.html')

helper.init(require.resolve('node-red'))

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

function loadCheckDuplicateUiBases ({ configNodes, flowNodes }) {
    const html = fs.readFileSync(uiBaseHtmlPath, 'utf8')
    const helperSrc = extractFunction(html, 'isEnvVarReference')
    const fnSrc = extractFunction(html, 'checkDuplicateUiBases')

    const removed = []
    let dirty = false
    const RED = {
        _db2debug: false,
        nodes: {
            eachConfig: (cb) => configNodes.forEach(cb),
            eachNode: (cb) => flowNodes.forEach(cb),
            remove: (id) => removed.push(id),
            dirty: (val) => { dirty = val }
        }
    }

    const sandbox = { RED, console, exports: {} }
    vm.runInNewContext(`
        ${helperSrc}
        ${fnSrc}
        exports.checkDuplicateUiBases = checkDuplicateUiBases
    `, sandbox, { filename: uiBaseHtmlPath })
    const { checkDuplicateUiBases } = sandbox.exports

    return { checkDuplicateUiBases, removed, isDirty: () => dirty }
}

describe('ui-template and subflow env-var ui tokens (#2137)', function () {
    describe('checkDuplicateUiBases', function () {
        it('preserves ${UI} env-var references while remapping stale literal ui-base IDs', function () {
            const configNodes = [
                { id: 'base-1', type: 'ui-base' },
                { id: 'base-2', type: 'ui-base' },
                { id: 'page-env', type: 'ui-page', ui: '${UI}' },
                { id: 'page-stale', type: 'ui-page', ui: 'base-2' }
            ]
            const flowNodes = [
                { id: 'tpl-env', type: 'ui-template', ui: '${UI}' },
                { id: 'tpl-stale', type: 'ui-template', ui: 'base-2' },
                { id: 'tpl-empty', type: 'ui-template', ui: '' }
            ]
            const { checkDuplicateUiBases, removed, isDirty } = loadCheckDuplicateUiBases({ configNodes, flowNodes })

            checkDuplicateUiBases()

            assert.deepEqual(removed, ['base-2'])
            assert.equal(isDirty(), true)
            assert.equal(configNodes[2].ui, '${UI}')
            assert.equal(configNodes[3].ui, 'base-1')
            assert.equal(flowNodes[0].ui, '${UI}')
            assert.equal(flowNodes[1].ui, 'base-1')
            assert.equal(flowNodes[2].ui, '')
        })
    })

    describe('ui-template runtime warnings', function () {
        beforeEach(function (done) {
            helper.startServer(done)
        })

        afterEach(function (done) {
            helper.unload()
            helper.stopServer(done)
        })

        function templateFlow (overrides) {
            return [
                {
                    id: 'node-ui-template',
                    type: 'ui-template',
                    z: 'tab-id',
                    name: 'Test Template',
                    templateScope: 'widget:ui',
                    ui: 'config-ui-base',
                    page: '',
                    group: '',
                    format: '<div>hi</div>',
                    ...overrides
                },
                ...testFlow1
            ]
        }

        it('registers cleanly when ui resolves to a valid ui-base', async function () {
            await helper.load(nodeImports, templateFlow({ ui: 'config-ui-base' }))
            const base = helper.getNode('config-ui-base')
            const tpl = helper.getNode('node-ui-template')
            should(tpl).be.an.Object()
            base.ui.widgets.has('node-ui-template').should.be.true()
            tpl.warn.called.should.be.false()
        })

        for (const [label, overrides, expected] of [
            ['unresolved ui token', { templateScope: 'widget:ui', ui: '${UI}' }, 'Unable to find configured ui-base: ${UI}'],
            ['missing ui-base id', { templateScope: 'widget:ui', ui: 'missing-base' }, 'Unable to find configured ui-base: missing-base'],
            ['missing ui-page id', { templateScope: 'widget:page', page: 'missing-page' }, 'Unable to find configured ui-page: missing-page'],
            ['missing ui-group id', { templateScope: 'local', group: 'missing-group' }, 'Unable to find configured ui-group: missing-group'],
            ['no parent configured', { templateScope: 'widget:ui', ui: '', page: '', group: '' }, 'No group, page, or ui-base configured']
        ]) {
            it(`warns on ${label}`, async function () {
                await helper.load(nodeImports, templateFlow(overrides))
                const tpl = helper.getNode('node-ui-template')
                tpl.warn.calledWith(expected).should.be.true()
            })
        }
    })
})
