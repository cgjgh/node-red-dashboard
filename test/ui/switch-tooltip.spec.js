const fs = require('fs')
const path = require('path')
const vm = require('vm')

const should = require('should') // eslint-disable-line no-unused-vars

const switchVuePath = path.join(__dirname, '../../ui/src/widgets/ui-switch/UISwitch.vue')
const switchHtmlPath = path.join(__dirname, '../../nodes/widgets/ui_switch.html')
const switchLocalePath = path.join(__dirname, '../../nodes/widgets/locales/en-US/ui_switch.json')

function loadSwitchSfc () {
    const src = fs.readFileSync(switchVuePath, 'utf8')
    const templateMatch = src.match(/<template>\n([\s\S]*?)\n<\/template>/)
    const scriptMatch = src.match(/<script>\n([\s\S]*?)\n<\/script>/)
    if (!templateMatch || !scriptMatch) {
        throw new Error('UISwitch.vue is missing <template> or <script>')
    }
    const script = scriptMatch[1]
        .replace("import DOMPurify from 'dompurify'\n", 'const DOMPurify = { sanitize: (value) => value }\n')
        .replace(/import \{ mapState \} from 'vuex'.*\n/, 'const mapState = () => ({})\n')
        .replace('export default ', 'module.exports = ')
    const sandbox = { module: { exports: {} }, exports: {} }
    vm.runInNewContext(script, sandbox, { filename: switchVuePath })
    return {
        template: templateMatch[1],
        component: sandbox.module.exports
    }
}

describe('ui-switch tooltip support (#389)', function () {
    const { template, component } = loadSwitchSfc()

    it('wraps .nrdb-switch with v-tooltip and activatorProps', function () {
        template.should.containEql('<v-tooltip :text="tooltip" :disabled="!tooltip?.length" location="bottom">')
        template.should.containEql('<template #activator="{ props: activatorProps }">')
        template.should.containEql('v-bind="activatorProps"')
        template.should.containEql('class="nrdb-switch"')
    })

    it('reads tooltip via getProperty', function () {
        const ctx = {
            getProperty (name) {
                return name === 'tooltip' ? 'Toggle relay' : undefined
            }
        }
        component.computed.tooltip.call(ctx).should.equal('Toggle relay')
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

    it('exposes tooltip default, uncommented editor input, and en-US label', function () {
        const html = fs.readFileSync(switchHtmlPath, 'utf8')
        const strippedJsComments = html.replace(/\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '')
        strippedJsComments.should.containEql('tooltip: { value: \'\' }')
        strippedJsComments.should.containEql('id="node-input-tooltip"')

        const locale = JSON.parse(fs.readFileSync(switchLocalePath, 'utf8'))
        locale['ui-switch'].label.should.have.property('tooltip', 'Tooltip')
    })
})
