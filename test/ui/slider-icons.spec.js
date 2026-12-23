const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const { parse, compileTemplate } = require('@vue/compiler-sfc')
const Vue = require('vue')
const { renderToString } = require('vue/server-renderer')

const sliderPath = path.join(__dirname, '../../ui/src/widgets/ui-slider/UISlider.vue')

function loadSliderRender () {
    const source = fs.readFileSync(sliderPath, 'utf8')
    const { descriptor } = parse(source)
    const compiled = compileTemplate({
        source: descriptor.template.content,
        filename: 'UISlider.vue',
        id: 'slider-icons-test'
    })
    assert.deepEqual(compiled.errors, [])

    const code = compiled.code
        .replace(/import\s+\{([^}]+)\}\s+from\s+"vue"/g, (_, names) => `const {${names.replace(/\bas\b/g, ':')}} = Vue`)
        .replace('export function render', 'return function render')
    // eslint-disable-next-line no-new-func
    return new Function('Vue', code)(Vue)
}

function makeVuetifySliderStub () {
    // Models Vuetify 3.11.3 VSlider + VInput slot precedence:
    // - VSlider wraps slots.label + slots.prepend into VInput's prepend slot
    // - VInput renders slots.prepend over prependIcon, and slots.append over appendIcon
    return {
        name: 'VSlider',
        props: ['label', 'prependIcon', 'appendIcon'],
        setup (props, { slots }) {
            return () => {
                const hasPrepend = !!(props.label || slots.label || slots.prepend || props.prependIcon)
                const hasAppend = !!(slots.append || props.appendIcon)
                const children = []
                if (hasPrepend) {
                    const prependContent = (slots.label || slots.prepend)
                        ? [slots.label ? slots.label({}) : null, slots.prepend ? slots.prepend({}) : null]
                        : (props.prependIcon ? [Vue.h('i', { class: props.prependIcon })] : [])
                    children.push(Vue.h('div', { class: 'v-input__prepend' }, prependContent))
                }
                if (hasAppend) {
                    const appendContent = slots.append
                        ? slots.append({})
                        : (props.appendIcon ? [Vue.h('i', { class: props.appendIcon })] : [])
                    children.push(Vue.h('div', { class: 'v-input__append' }, appendContent))
                }
                return Vue.h('div', { class: 'v-slider' }, children)
            }
        }
    }
}

const VIconStub = {
    name: 'VIcon',
    props: ['icon'],
    setup (props) {
        return () => Vue.h('i', { class: `v-icon ${props.icon}` })
    }
}

const VTextFieldStub = {
    name: 'VTextField',
    setup () {
        return () => Vue.h('input', { type: 'number' })
    }
}

describe('ui-slider prepend and append icons', function () {
    const render = loadSliderRender()

    async function renderSlider ({ label = '', iconPrepend = '', iconAppend = '', showTextField = false, direction = 'horizontal' } = {}) {
        const makeMdiIcon = (icon) => icon ? 'mdi-' + icon.replace(/^mdi-/, '') : null
        const app = Vue.createSSRApp({
            data () {
                return {
                    state: { enabled: true },
                    sliderValue: 5,
                    textFieldValue: 5,
                    className: '',
                    colorTrack: '',
                    tickScaleY: 3,
                    tickScaleX: 0.5,
                    thumbLabel: true,
                    min: 0,
                    max: 10,
                    step: 1,
                    direction,
                    showTicks: 'always',
                    isReverse: false,
                    color: '',
                    colorThumb: '',
                    label,
                    iconPrepend: makeMdiIcon(iconPrepend),
                    iconAppend: makeMdiIcon(iconAppend),
                    showTextField
                }
            },
            methods: {
                onSliderChange () {},
                onSliderBlur () {},
                onTextFieldBlur () {},
                onEnter () {}
            },
            render
        })
        app.component('VSlider', makeVuetifySliderStub())
        app.component('VIcon', VIconStub)
        app.component('VTextField', VTextFieldStub)
        return renderToString(app)
    }

    it('renders prepend icon without an empty label span when label is empty', async function () {
        const html = await renderSlider({ iconPrepend: 'minus', label: '' })
        assert.match(html, /class="v-input__prepend"/)
        assert.match(html, /mdi-minus/)
        assert.doesNotMatch(html, /<span/)
    })

    it('renders both label and prepend icon when both are configured', async function () {
        const html = await renderSlider({ iconPrepend: 'minus', label: 'Volume' })
        assert.match(html, /class="v-input__prepend"/)
        assert.match(html, /<span>Volume<\/span>/)
        assert.match(html, /mdi-minus/)
    })

    it('renders append icon without text field when showTextField is false', async function () {
        const html = await renderSlider({ iconAppend: 'plus', showTextField: false })
        assert.match(html, /class="v-input__append"/)
        assert.match(html, /mdi-plus/)
        assert.doesNotMatch(html, /nrdb-ui-widget-dashboard-ui-slider-text-field/)
    })

    it('renders both append icon and text field when showTextField is true', async function () {
        const html = await renderSlider({ iconAppend: 'plus', showTextField: true })
        assert.match(html, /class="v-input__append"/)
        assert.match(html, /mdi-plus/)
        assert.match(html, /me-2/)
        assert.match(html, /id="nrdb-ui-widget-dashboard-ui-slider-text-field"/)
    })

    it('renders no prepend or append containers when label, icons, and text field are omitted', async function () {
        const html = await renderSlider()
        assert.doesNotMatch(html, /v-input__prepend/)
        assert.doesNotMatch(html, /v-input__append/)
    })
})
