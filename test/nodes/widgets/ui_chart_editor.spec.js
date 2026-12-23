const fs = require('fs')
const path = require('path')
const vm = require('vm')

const should = require('should')

const uiChartHtmlPath = path.join(__dirname, '../../../nodes/widgets/ui_chart.html')

function loadUiChartEditor () {
    const html = fs.readFileSync(uiChartHtmlPath, 'utf8')
    const match = html.match(/<script type="text\/javascript">\s*([\s\S]*?)\s*<\/script>/)
    if (!match) {
        throw new Error('Could not find editor script in ui_chart.html')
    }

    let registered = null
    const RED = {
        _: (key) => key,
        validators: {
            number (blankAllowed) {
                return function (v) {
                    return (blankAllowed && (v === '' || v === undefined)) || (v !== '' && !isNaN(v))
                }
            }
        },
        nodes: {
            registerType (type, def) {
                if (type === 'ui-chart') {
                    registered = def
                }
            }
        }
    }

    const sandbox = { RED, $: () => ({}) }
    vm.runInNewContext(match[1], sandbox, { filename: uiChartHtmlPath })
    if (!registered) {
        throw new Error('ui-chart type was not registered')
    }
    return registered
}

describe('ui-chart editor x-axis limit validation (#227)', function () {
    const def = loadUiChartEditor()

    it('keeps removeOlder default value of 1 and removes required flag', function () {
        def.defaults.removeOlder.value.should.equal(1)
        should(def.defaults.removeOlder.required).not.equal(true)
    })

    it('accepts blank and numeric values for removeOlder', function () {
        const validate = def.defaults.removeOlder.validate
        validate('').should.be.true()
        validate('   ').should.be.true()
        validate(undefined).should.be.true()
        validate('1').should.be.true()
        validate(1).should.be.true()
        validate('0').should.be.true()
        validate(0).should.be.true()
        validate('1.5').should.be.true()
    })

    it('rejects non-numeric values for removeOlder', function () {
        const validate = def.defaults.removeOlder.validate
        validate('abc').should.be.false()
        validate('1h').should.be.false()
    })

    it('continues validating removeOlderPoints as optional number', function () {
        const validate = def.defaults.removeOlderPoints.validate
        validate('').should.be.true()
        validate('100').should.be.true()
        validate('abc').should.be.false()
    })
})
