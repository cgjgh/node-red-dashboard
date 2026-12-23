const fs = require('fs')
const path = require('path')
const vm = require('vm')

const should = require('should') // eslint-disable-line no-unused-vars

const tableVuePath = path.join(__dirname, '../../ui/src/widgets/ui-table/UITable.vue')

function loadTableSfc () {
    const src = fs.readFileSync(tableVuePath, 'utf8')
    const templateMatch = src.match(/<template>\n([\s\S]*?)\n<\/template>/)
    const scriptMatch = src.match(/<script>\n([\s\S]*?)\n<\/script>/)
    if (!templateMatch || !scriptMatch) {
        throw new Error('UITable.vue is missing <template> or <script>')
    }
    const script = scriptMatch[1]
        .replace("import UITableCell from './UITableCell.vue'\n", 'const UITableCell = {}\n')
        .replace("import { mergeRows, remapSelection } from './helpers/rows.helper.js'\n", 'const mergeRows = (a, b) => [...(a || []), ...(b || [])]; const remapSelection = (s) => s\n')
        .replace(/import \{ mapState \} from 'vuex'.*\n/, 'const mapState = () => ({})\n')
        .replace('export default ', 'module.exports = ')
    const sandbox = { module: { exports: {} }, exports: {} }
    vm.runInNewContext(script, sandbox, { filename: tableVuePath })
    return {
        template: templateMatch[1],
        component: sandbox.module.exports
    }
}

describe('ui-table dynamic label support (#2009)', function () {
    const { template, component } = loadTableSfc()

    it('binds title label element to computed label instead of props.label', function () {
        template.should.containEql('<label v-if="label" ref="title" class="nrdb-ui-table-title">{{ label }}</label>')
        template.should.not.containEql('v-if="props.label"')
    })

    it('registers onDynamicProperties with $dataTracker in created()', function () {
        let trackerArgs = null
        const ctx = {
            id: 'table-1',
            onMsgInput () {},
            onLoad () {},
            onDynamicProperties () {},
            $dataTracker (...args) {
                trackerArgs = args
            }
        }
        component.created.call(ctx)
        should(trackerArgs).be.an.Array().and.have.length(4)
        trackerArgs[0].should.equal('table-1')
        trackerArgs[1].should.equal(ctx.onMsgInput)
        trackerArgs[2].should.equal(ctx.onLoad)
        trackerArgs[3].should.equal(ctx.onDynamicProperties)
    })

    it('reads label via getProperty and updates it via onDynamicProperties', function () {
        const readCtx = {
            getProperty (name) {
                return name === 'label' ? 'Dynamic Table' : undefined
            }
        }
        component.computed.label.call(readCtx).should.equal('Dynamic Table')

        const updates = {}
        const updateCtx = {
            updateDynamicProperty (prop, val) {
                updates[prop] = val
            }
        }
        component.methods.onDynamicProperties.call(updateCtx, { ui_update: { label: 'Renamed' } })
        updates.should.have.property('label', 'Renamed')
    })

    it('preserves localData on label-only messages without payload', function () {
        let commits = 0
        let recalculated = 0
        const ctx = {
            localData: [{ id: 1 }],
            $store: {
                commit () { commits++ }
            },
            calculatePaginatedRows () { recalculated++ }
        }
        component.methods.onMsgInput.call(ctx, { ui_update: { label: 'New Title' } })
        ctx.localData.should.deepEqual([{ id: 1 }])
        commits.should.equal(0)
        recalculated.should.equal(0)
    })
})
