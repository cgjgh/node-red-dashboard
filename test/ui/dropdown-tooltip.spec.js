const fs = require('fs')
const path = require('path')
const vm = require('vm')

const should = require('should') // eslint-disable-line no-unused-vars

const dropdownVuePath = path.join(__dirname, '../../ui/src/widgets/ui-dropdown/UIDropdown.vue')
const dropdownHtmlPath = path.join(__dirname, '../../nodes/widgets/ui_dropdown.html')

function loadDropdownSfc () {
    const src = fs.readFileSync(dropdownVuePath, 'utf8')
    const templateMatch = src.match(/<template>\n([\s\S]*?)\n<\/template>/)
    const scriptMatch = src.match(/<script>\n([\s\S]*?)\n<\/script>/)
    if (!templateMatch || !scriptMatch) {
        throw new Error('UIDropdown.vue is missing <template> or <script>')
    }
    const script = scriptMatch[1]
        .replace("import DOMPurify from 'dompurify'\n", 'const DOMPurify = { sanitize: (value) => value }\n')
        .replace(/import \{ mapState \} from 'vuex'.*\n/, 'const mapState = () => ({})\n')
        .replace('export default ', 'module.exports = ')
    const sandbox = { module: { exports: {} }, exports: {} }
    vm.runInNewContext(script, sandbox, { filename: dropdownVuePath })
    return {
        template: templateMatch[1],
        component: sandbox.module.exports
    }
}

describe('ui-dropdown tooltip support (#385)', function () {
    const { template, component } = loadDropdownSfc()

    it('wraps both v-combobox and v-select with v-tooltip and activatorProps', function () {
        template.should.containEql('<v-tooltip :text="tooltip" :disabled="!tooltip?.length" location="bottom">')
        template.should.containEql('<template #activator="{ props: activatorProps }">')
        const matches = template.match(/v-bind="activatorProps"/g) || []
        matches.should.have.length(2)
    })

    it('reads tooltip via getProperty', function () {
        const ctx = {
            getProperty (name) {
                return name === 'tooltip' ? 'Choose an item' : undefined
            }
        }
        component.computed.tooltip.call(ctx).should.equal('Choose an item')
    })

    it('updates tooltip via onDynamicProperties', function () {
        const updates = {}
        const ctx = {
            updateDynamicProperty (prop, val) {
                updates[prop] = val
            }
        }
        component.methods.onDynamicProperties.call(ctx, { ui_update: { tooltip: 'Dynamic hint' } })
        updates.should.have.property('tooltip', 'Dynamic hint')
    })

    it('exposes an uncommented tooltip input in ui_dropdown.html', function () {
        const html = fs.readFileSync(dropdownHtmlPath, 'utf8')
        const stripped = html.replace(/<!--[\s\S]*?-->/g, '')
        stripped.should.containEql('id="node-input-tooltip"')
    })
})
