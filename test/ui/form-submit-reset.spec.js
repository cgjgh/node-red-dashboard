const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const { hasValue, toMultiValue, toNumberValue } = require('../../ui/src/widgets/ui-form/form-values.js')

const formPath = path.join(__dirname, '../../ui/src/widgets/ui-form/UIForm.vue')

function loadFormComponent () {
    const source = fs.readFileSync(formPath, 'utf8')
    const script = source.match(/<script>([\s\S]*?)<\/script>/)[1]
        .replace(/^import .*$/gm, '')
        .replace('export default ', 'module.exports = ')
    const sandbox = {
        module: { exports: {} },
        exports: {},
        mapState: () => ({}),
        hasValue,
        toMultiValue,
        toNumberValue,
        console
    }
    vm.runInNewContext(script, sandbox, { filename: formPath })
    return sandbox.module.exports
}

function makeSimulatedVForm (ctx, options) {
    // Models Vuetify 3.11.3 VForm.onSubmit + validation.reset():
    // validate() reads current values after a microtask tick, while reset() clears model & silently resets validation
    const state = {
        internalErrorMessages: [],
        get displayedErrors () {
            return state.isPristine ? [] : state.internalErrorMessages
        },
        isPristine: true,
        resetCalled: false,
        events: []
    }

    async function validate (silent = false) {
        await Promise.resolve()
        const errors = []
        for (const opt of options) {
            if (opt.required && !hasValue(opt.type, ctx.input[opt.key])) {
                errors.push(`${opt.label} is required`)
            }
        }
        state.internalErrorMessages = errors
        state.isPristine = silent
        state.events.push(silent ? 'validate:silent' : 'validate:submit')
        return { valid: errors.length === 0, errors }
    }

    async function reset () {
        state.resetCalled = true
        state.events.push('reset')
        for (const opt of options) {
            ctx.input[opt.key] = null
        }
        await Promise.resolve()
        state.isPristine = true
        // Vuetify validateOn='input' calls validate(true) on resetValidation
        await validate(true)
    }

    return {
        state,
        ref: { validate, reset },
        makeSubmitEvent () {
            const ready = validate(false)
            return {
                then: ready.then.bind(ready),
                catch: ready.catch.bind(ready),
                finally: ready.finally.bind(ready)
            }
        }
    }
}

describe('ui-form onSubmit and resetOnSubmit (#1701)', function () {
    const component = loadFormComponent()

    it('awaits Vuetify validation before resetting so required fields stay clean', async function () {
        const options = [
            { key: 'name', label: 'Name', type: 'text', required: true },
            { key: 'agree', label: 'Agree', type: 'checkbox', required: false },
            { key: 'count', label: 'Count', type: 'number', required: false }
        ]
        const emitted = []
        const ctx = {
            id: 'form-1',
            props: { resetOnSubmit: true },
            options,
            input: { name: 'Alice', stale: 'old', count: '42' },
            $socket: { emit: (...args) => emitted.push(args) },
            reset () { return component.methods.reset.call(this) }
        }
        const vform = makeSimulatedVForm(ctx, options)
        ctx.$refs = { form: vform.ref }

        const event = vform.makeSubmitEvent()
        await component.methods.onSubmit.call(ctx, event)

        assert.equal(vform.state.resetCalled, true)
        assert.deepEqual(vform.state.events, ['validate:submit', 'reset', 'validate:silent'])
        assert.deepEqual(vform.state.displayedErrors, [])
        assert.equal(vform.state.isPristine, true)
        assert.deepEqual(structuredClone(emitted), [[
            'widget-action',
            'form-1',
            {
                payload: { name: 'Alice', agree: false, count: 42 },
                _event: 'submit'
            }
        ]])
    })

    it('does not emit or reset when async validation resolves invalid', async function () {
        const options = [{ key: 'name', label: 'Name', type: 'text', required: true }]
        const emitted = []
        const ctx = {
            id: 'form-1',
            props: { resetOnSubmit: true },
            options,
            input: { name: '' },
            $socket: { emit: (...args) => emitted.push(args) },
            reset () { return component.methods.reset.call(this) }
        }
        const vform = makeSimulatedVForm(ctx, options)
        ctx.$refs = { form: vform.ref }

        const event = vform.makeSubmitEvent()
        await component.methods.onSubmit.call(ctx, event)

        assert.equal(vform.state.resetCalled, false)
        assert.deepEqual(vform.state.displayedErrors, ['Name is required'])
        assert.equal(vform.state.isPristine, false)
        assert.deepEqual(emitted, [])
    })

    it('normalizes and updates input when called without a thenable event and resetOnSubmit is false', async function () {
        const options = [
            { key: 'name', label: 'Name', type: 'text', required: false },
            { key: 'tags', label: 'Tags', type: 'multiselect', required: false },
            { key: 'num', label: 'Num', type: 'number', required: false },
            { key: 'flag', label: 'Flag', type: 'switch', required: false }
        ]
        const emitted = []
        let resetCalled = false
        const ctx = {
            id: 'form-2',
            props: { resetOnSubmit: false },
            options,
            input: { name: null, tags: 'a', num: '', flag: undefined, extra: 'drop-me' },
            $socket: { emit: (...args) => emitted.push(args) },
            reset () { resetCalled = true }
        }

        await component.methods.onSubmit.call(ctx)

        assert.equal(resetCalled, false)
        assert.deepEqual(structuredClone(ctx.input), { name: '', tags: ['a'], num: null, flag: false })
        assert.deepEqual(structuredClone(emitted), [[
            'widget-action',
            'form-2',
            {
                payload: { name: '', tags: ['a'], num: null, flag: false },
                _event: 'submit'
            }
        ]])
    })
})
