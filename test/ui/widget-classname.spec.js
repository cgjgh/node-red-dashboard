const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const widgetsDir = path.join(__dirname, '../../ui/src/widgets')

function collectVueFiles (dir) {
    const files = []
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name)
        if (entry.isDirectory()) {
            files.push(...collectVueFiles(fullPath))
        } else if (entry.name.endsWith('.vue')) {
            files.push(fullPath)
        }
    }
    return files
}

describe('widget className bindings', function () {
    const vueFiles = collectVueFiles(widgetsDir)

    it('scans widget Vue components', function () {
        assert.ok(vueFiles.length > 0, 'Expected widget Vue files to exist')
    })

    it('does not reference undefined bare className or this.className in widgets', function () {
        const offending = []

        for (const file of vueFiles) {
            const source = fs.readFileSync(file, 'utf8')
            // Check template :class="..." expressions for bare className (not props.className / state.className)
            const templateMatch = source.match(/<template[\s\S]*<\/template>/)
            const template = templateMatch ? templateMatch[0] : ''
            const hasBareTemplateClassName = /(?<![.\w$])className\b/.test(
                [...template.matchAll(/:class="([^"]*)"/g)].map(m => m[1]).join(' ')
            )
            // Check script for this.className
            const scriptMatch = source.match(/<script[\s\S]*<\/script>/)
            const script = scriptMatch ? scriptMatch[0] : ''
            const hasThisClassName = /\bthis\.className\b/.test(script)

            if (hasBareTemplateClassName || hasThisClassName) {
                // Only flag if the component does not define className in props/data/computed
                const definesClassName = /\bclassName\s*[:(]/.test(script)
                if (!definesClassName) {
                    offending.push(path.relative(widgetsDir, file))
                }
            }
        }

        assert.deepEqual(offending, [])
    })
})
