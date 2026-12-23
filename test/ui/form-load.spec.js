const fs = require('fs')
const path = require('path')
const vm = require('vm')

const should = require('should')

const formValues = require('../../ui/src/widgets/ui-form/form-values.js')

const formVuePath = path.join(__dirname, '../../ui/src/widgets/ui-form/UIForm.vue')

function loadFormComponent () {
    const src = fs.readFileSync(formVuePath, 'utf8')
    const scriptMatch = src.match(/<script>\n([\s\S]*?)\n<\/script>/)
    if (!scriptMatch) {
        throw new Error('UIForm.vue is missing <script>')
    }
    const script = scriptMatch[1]
        .replace(/import \{ mapState \} from 'vuex'.*\n/, 'const mapState = () => ({})\n')
        .replace("import { hasValue, toMultiValue, toNumberValue } from './form-values.js'\n", 'const { hasValue, toMultiValue, toNumberValue } = formValues\n')
        .replace('export default ', 'module.exports = ')
    const sandbox = { module: { exports: {} }, exports: {}, formValues }
    vm.runInNewContext(script, sandbox, { filename: formVuePath })
    return sandbox.module.exports
}

describe('UIForm widget-load handling (#1909)', function () {
    const component = loadFormComponent()

    it('registers onLoad as the third argument to $dataTracker in created()', function () {
        let trackerArgs = null
        const ctx = {
            id: 'form-1',
            onInput () {},
            onLoad () {},
            onDynamicProperties () {},
            $dataTracker (...args) {
                trackerArgs = args
            }
        }
        component.created.call(ctx)
        should(trackerArgs).be.an.Array().and.have.length(4)
        trackerArgs[0].should.equal('form-1')
        trackerArgs[1].should.equal(ctx.onInput)
        trackerArgs[2].should.equal(ctx.onLoad)
        trackerArgs[3].should.equal(ctx.onDynamicProperties)
    })

    it('commits data/bind, populates input including multiselect and zero, and schedules validate on onLoad', function () {
        const commits = []
        const nextTicks = []
        let validateCalls = 0
        const ctx = {
            id: 'form-1',
            input: {},
            options: [
                { key: 'name', type: 'text' },
                { key: 'count', type: 'number' },
                { key: 'tags', type: 'multiselect' }
            ],
            $refs: {
                form: {
                    validate () { validateCalls++ }
                }
            },
            $store: {
                commit (type, payload) {
                    commits.push({ type, payload })
                }
            },
            $nextTick (cb) {
                nextTicks.push(cb)
            },
            validate: component.methods.validate,
            onInput: component.methods.onInput
        }
        const msg = { payload: { name: 'Alice', count: 0, tags: 'a' } }

        component.methods.onLoad.call(ctx, msg)

        commits.should.have.length(1)
        commits[0].type.should.equal('data/bind')
        commits[0].payload.widgetId.should.equal('form-1')
        commits[0].payload.msg.should.equal(msg)
        ctx.input.should.deepEqual({ name: 'Alice', count: 0, tags: ['a'] })
        nextTicks.should.have.length(1)
        nextTicks[0]()
        validateCalls.should.equal(1)
    })

    it('ignores null and undefined messages in onLoad', function () {
        const commits = []
        const ctx = {
            id: 'form-1',
            input: { existing: 'value' },
            options: [{ key: 'existing', type: 'text' }],
            $store: {
                commit (type, payload) {
                    commits.push({ type, payload })
                }
            },
            onInput: component.methods.onInput
        }

        component.methods.onLoad.call(ctx, null)
        component.methods.onLoad.call(ctx, undefined)

        commits.should.deepEqual([])
        ctx.input.should.deepEqual({ existing: 'value' })
    })

    it('commits without throwing or modifying input when payload is missing or non-object', function () {
        const commits = []
        const ctx = {
            id: 'form-1',
            input: { name: 'keep' },
            options: [{ key: 'name', type: 'text' }],
            $store: {
                commit (type, payload) {
                    commits.push({ type, payload })
                }
            },
            $nextTick () {},
            validate: component.methods.validate,
            onInput: component.methods.onInput
        }
        const uiUpdateMsg = { ui_update: { label: 'New' } }
        component.methods.onLoad.call(ctx, uiUpdateMsg)
        component.methods.onInput.call(ctx, { payload: 'not-an-object' })

        commits.should.have.length(1)
        commits[0].type.should.equal('data/bind')
        commits[0].payload.widgetId.should.equal('form-1')
        commits[0].payload.msg.should.equal(uiUpdateMsg)
        ctx.input.should.deepEqual({ name: 'keep' })
    })
})
