const fs = require('fs')
const path = require('path')
const vm = require('vm')

const { parse } = require('@vue/compiler-sfc')
const should = require('should') // eslint-disable-line no-unused-vars

function loadGetGroupWidgets (relPath) {
    const file = path.join(__dirname, '../..', relPath)
    const { descriptor } = parse(fs.readFileSync(file, 'utf8'))
    const code = descriptor.script.content
        .replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*/g, '')
        .replace('export default ', 'module.exports = ')
    const sandbox = {
        module: { exports: {} },
        exports: {},
        BaselineLayout: {},
        ConfirmDialog: {},
        DialogGroup: {},
        EditControls: {},
        Responsiveness: {},
        WidgetGroup: {},
        WYSIWYG: {},
        mapState: () => ({}),
        mapGetters: () => ({}),
        console
    }
    vm.runInNewContext(code, sandbox, { filename: file })
    return sandbox.module.exports.methods.getGroupWidgets
}

describe('layout edit mode widget ordering (#2466)', function () {
    let ui
    const layouts = [
        { name: 'Grid.vue', path: 'ui/src/layouts/Grid.vue' },
        { name: 'Flex.vue', path: 'ui/src/layouts/Flex.vue' }
    ]

    before(async function () {
        ui = (await import('../../ui/src/store/ui.mjs')).default
    })

    for (const layout of layouts) {
        describe(layout.name, function () {
            it('matches widgetsByGroup order when subflow widgets and spacers are present', function () {
                const getGroupWidgets = loadGetGroupWidgets(layout.path)
                const state = {
                    widgets: {
                        sp1: { id: 'sp1', type: 'ui-spacer', props: { group: 'g1' }, layout: { order: 1 } },
                        sfBtn1: { id: 'sfBtn1', type: 'ui-button', props: { group: 'g1', subflow: { id: 'sf1', order: 2 } }, layout: { order: 2 } },
                        sp2: { id: 'sp2', type: 'ui-spacer', props: { group: 'g1' }, layout: { order: 3 } },
                        sfBtn2: { id: 'sfBtn2', type: 'ui-button', props: { group: 'g1', subflow: { id: 'sf1', order: 2 } }, layout: { order: 4 } },
                        sp3: { id: 'sp3', type: 'ui-spacer', props: { group: 'g1' }, layout: { order: 5 } }
                    }
                }
                const widgetsByGroup = ui.getters.widgetsByGroup(state)
                const runtimeOrder = widgetsByGroup('g1').map(w => w.id)
                const editOrder = getGroupWidgets.call({ widgetsByGroup }, 'g1').map(w => w.id)

                runtimeOrder.should.eql(['sp1', 'sfBtn1', 'sfBtn2', 'sp2', 'sp3'])
                editOrder.should.eql(runtimeOrder)
            })

            it('keeps regular widgets sorted consistently with widgetsByGroup', function () {
                const getGroupWidgets = loadGetGroupWidgets(layout.path)
                const state = {
                    widgets: {
                        w3: { id: 'w3', type: 'ui-text', props: { group: 'g1' }, layout: { order: 3 } },
                        w1: { id: 'w1', type: 'ui-text', props: { group: 'g1' }, layout: { order: 1 } },
                        w2: { id: 'w2', type: 'ui-text', props: { group: 'g1' }, layout: { order: 2 } }
                    }
                }
                const widgetsByGroup = ui.getters.widgetsByGroup(state)
                const runtimeOrder = widgetsByGroup('g1').map(w => w.id)
                const editOrder = getGroupWidgets.call({ widgetsByGroup }, 'g1').map(w => w.id)

                runtimeOrder.should.eql(['w1', 'w2', 'w3'])
                editOrder.should.eql(runtimeOrder)
            })
        })
    }
})
