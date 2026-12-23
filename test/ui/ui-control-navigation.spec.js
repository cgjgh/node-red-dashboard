const fs = require('fs')
const path = require('path')
const vm = require('vm')

const { parse } = require('@vue/compiler-sfc')
const should = require('should') // eslint-disable-line no-unused-vars
const { createMemoryHistory, createRouter } = require('vue-router')

function loadUIControlMounted () {
    const file = path.join(__dirname, '../../ui/src/widgets/ui-control/UIControl.vue')
    const { descriptor } = parse(fs.readFileSync(file, 'utf8'))
    const code = descriptor.script.content
        .replace(/import\s+[\s\S]*?from\s+['"][^'"]+['"]\s*/g, '')
        .replace('export default ', 'module.exports = ')
    const sandbox = {
        module: { exports: {} },
        exports: {},
        mapState: () => ({}),
        mapGetters: () => ({}),
        getFirstEnabledPage: () => null,
        console
    }
    vm.runInNewContext(code, sandbox, { filename: file })
    return sandbox.module.exports.mounted
}

function loadAppPageRouteRegistrar () {
    const file = path.join(__dirname, '../../ui/src/App.vue')
    const { descriptor } = parse(fs.readFileSync(file, 'utf8'))
    const script = descriptor.script.content
    const start = script.indexOf('// loop over pages, add them to vue router')
    const end = script.indexOf('if (payload.pages && Object.values(payload.pages).length > 0)')
    if (start === -1 || end === -1) {
        throw new Error('Could not locate App.vue page route registration block')
    }
    const block = script.slice(start, end)
    const sandbox = { exports: {}, console }
    vm.runInNewContext(`exports.register = function (payload, layouts) {\n${block}\n}`, sandbox, { filename: file })
    return sandbox.exports.register
}

describe('page routing with duplicate page names (#1154)', function () {
    it('registers distinct Vue Router routes for pages sharing the same name', function () {
        const router = createRouter({
            history: createMemoryHistory(),
            routes: []
        })
        const registerPages = loadAppPageRouteRegistrar()
        const payload = {
            dashboards: {
                d1: { id: 'd1', name: 'Dash', headerContent: 'page', path: '/dashboard' }
            },
            pages: {
                p1: { id: 'p1', name: 'Home', path: '/home-1', ui: 'd1', layout: 'grid', order: 1 },
                p2: { id: 'p2', name: 'Home', path: '/home-2', ui: 'd1', layout: 'grid', order: 2 }
            }
        }
        const layouts = { grid: { template: '<div />' } }

        registerPages.call({ setup: { basePath: '/dashboard' }, $router: router }, payload, layouts)

        structuredClone(payload.pages.p1.route).should.eql({ path: '/dashboard/home-1', name: 'Page:p1' })
        structuredClone(payload.pages.p2.route).should.eql({ path: '/dashboard/home-2', name: 'Page:p2' })
        router.resolve({ name: 'Page:p1' }).path.should.equal('/dashboard/home-1')
        router.resolve({ name: 'Page:p2' }).path.should.equal('/dashboard/home-2')
    })

    describe('UIControl navigation handler', function () {
        function createVm (pages, currentId = 'p1') {
            const pushes = []
            let listener = null
            let goCalled = 0
            const vm = {
                id: 'ctl-1',
                props: { events: 'none' },
                pages,
                $route: { meta: { id: currentId } },
                $router: {
                    push (target) {
                        pushes.push(target)
                        return Promise.resolve()
                    },
                    go () {
                        goCalled++
                    }
                },
                $socket: {
                    on (evt, fn) {
                        if (evt === 'ui-control:ctl-1') {
                            listener = fn
                        }
                    },
                    emit () {}
                },
                $store: { commit () {} },
                $nextTick: () => Promise.resolve(),
                routeChanged () {}
            }
            loadUIControlMounted().call(vm)
            return {
                pushes,
                get goCalled () { return goCalled },
                async send (payload) {
                    listener({ payload })
                    await new Promise(resolve => setTimeout(resolve, 10))
                }
            }
        }

        const duplicatePages = {
            p1: { id: 'p1', name: 'Home', order: 1, route: { name: 'Page:p1', path: '/home-1' } },
            p2: { id: 'p2', name: 'Home', order: 2, route: { name: 'Page:p2', path: '/home-2' } },
            p3: { id: 'p3', name: 'About', order: 3, route: { name: 'Page:p3', path: '/about' } }
        }

        it('pushes once with query when navigating by numeric index including 0', async function () {
            const ctx = createVm(duplicatePages, 'p2')
            await ctx.send({ page: 0, query: { a: '1' } })
            structuredClone(ctx.pushes).should.eql([{ name: 'Page:p1', query: { a: '1' } }])

            ctx.pushes.length = 0
            await ctx.send({ page: 1 })
            structuredClone(ctx.pushes).should.eql([{ name: 'Page:p2', query: undefined }])
        })

        it('navigates across duplicate-named pages using +1, -1, page ID and page name', async function () {
            const ctx = createVm(duplicatePages, 'p1')
            await ctx.send({ page: '+1' })
            structuredClone(ctx.pushes).should.eql([{ name: 'Page:p2', query: undefined }])

            ctx.pushes.length = 0
            await ctx.send({ page: '-1' })
            structuredClone(ctx.pushes).should.eql([{ name: 'Page:p3', query: undefined }])

            ctx.pushes.length = 0
            await ctx.send({ page: 'p2', query: { tab: 'x' } })
            structuredClone(ctx.pushes).should.eql([{ name: 'Page:p2', query: { tab: 'x' } }])

            ctx.pushes.length = 0
            await ctx.send({ page: 'About' })
            structuredClone(ctx.pushes).should.eql([{ name: 'Page:p3', query: undefined }])
        })

        it('refreshes on empty string and does not push on unknown page', async function () {
            const ctx = createVm(duplicatePages, 'p1')
            await ctx.send({ page: '' })
            ctx.goCalled.should.equal(1)
            structuredClone(ctx.pushes).should.eql([])

            await ctx.send({ page: 'Missing' })
            structuredClone(ctx.pushes).should.eql([])
        })
    })
})
