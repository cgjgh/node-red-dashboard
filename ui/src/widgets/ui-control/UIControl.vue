<script>
import { mapGetters, mapState } from 'vuex'

export default {
    name: 'DBUIControl',
    inject: ['$socket', '$dataTracker'],
    props: {
        id: { type: String, required: true },
        props: { type: Object, default: () => ({}) }
    },
    data () {
        return {

        }
    },
    computed: {
        ...mapState('data', ['messages']),
        ...mapState('ui', ['pages', 'groups', 'widgets', 'selectedTab']),
        ...mapGetters('ui', ['findBy', 'pageById'])
    },
    watch: {
        '$route.meta.id': {
            handler (val) {
                // this only fire if we switch between two pages of the same layout type,
                // the full component isn't torn down, so we can watch for changes
                this.routeChanged()
            }
        },
        selectedTab: {
            immediate: true,
            handler (tab) {
                this.tabChanged(tab)
            }
        }
    },
    mounted () {
        // if this is being built, then we';ve just loaded a new page
        this.routeChanged()
        const vue = this
        // listen for messages
        const handle = async (msg) => {
            const payload = msg.payload

            function set (type, id, prop, value) {
                if (type === 'widget') {
                    vue.$store.commit('ui/widgetState', {
                        widgetId: id,
                        config: {
                            [prop]: value
                        }
                    })
                } else {
                    vue.$store.commit('ui/setProperty', {
                        item: type,
                        itemId: id,
                        property: prop,
                        value
                    })
                }
            }

            let navigation = Promise.resolve()
            if ('page' in payload) {
                const page = payload.tab ?? payload.page
                const query = payload.query
                const pages = Object.values(this.pages).sort((a, b) => {
                    return a.order - b.order
                })
                let targetPage = null
                if (typeof page === 'number') {
                    // we have a number, which should link to an index of the page, i.e. 0 = first page, etc.
                    if (page < 0 || page > pages.length - 1) {
                        // out of range
                        console.error('ui-control: page index out of range')
                        return
                    }
                    targetPage = pages[page]
                } else if (typeof page === 'string') {
                    // get current index of existing page
                    const index = pages.findIndex((p) => {
                        return p.id === this.$route.meta.id
                    })
                    if (page === '') {
                        // refresh the current view
                        this.$router.go()
                        return
                    } else if (page === '+1') {
                        // get next page
                        targetPage = pages.length === index + 1 ? pages[0] : pages[index + 1]
                    } else if (page === '-1') {
                        // get previous page
                        targetPage = index <= 0 ? pages[pages.length - 1] : pages[index - 1]
                    } else {
                        targetPage = this.pages[page] || pages.find((p) => p.name === page)
                    }
                } else {
                    // we don't support any other types
                    console.error('ui-control: page must be a string or number')
                    return
                }
                if (!targetPage) {
                    console.error(`ui-control: page '${page}' not found`)
                } else {
                    // navigate to the tab/page
                    try {
                        navigation = this.$router.push({
                            name: targetPage.route?.name || `Page:${targetPage.id}`,
                            query
                        })
                    } catch (err) {
                        console.error(err)
                    }
                }
            }

            // Pages
            payload.pages?.show?.forEach(pageId => set('page', pageId, 'visible', true))
            payload.pages?.hide?.forEach(pageId => set('page', pageId, 'visible', false))
            payload.pages?.disable?.forEach(pageId => set('page', pageId, 'disabled', true))
            payload.pages?.enable?.forEach(pageId => set('page', pageId, 'disabled', false))

            // Tabs, stored as a list of hidden tab ids on their page
            const setTabVisibility = ({ page, tab }, visible) => {
                if (!vue.pages?.[page]) {
                    return
                }
                const hiddenTabs = (vue.pages[page].hiddenTabs || []).filter(id => id !== tab)
                set('page', page, 'hiddenTabs', visible ? hiddenTabs : [...hiddenTabs, tab])
            }
            payload.pageTabs?.show?.forEach(tab => setTabVisibility(tab, true))
            payload.pageTabs?.hide?.forEach(tab => setTabVisibility(tab, false))

            // dialog groups only exist on their own page, so let a page change render first
            await navigation.catch(() => {})
            await this.$nextTick()

            // Groups
            const handleVisibility = (id, group, visibility) => {
                if (group?.groupType === 'dialog') {
                    set('group', id, 'showDialog', `${visibility}-${Date.now().toString()}`)
                } else {
                    set('group', id, 'visible', visibility === 'true')
                }
            }

            payload.groups?.show?.forEach(id => handleVisibility(id, vue.groups?.[id], 'true'))
            payload.groups?.hide?.forEach(id => handleVisibility(id, vue.groups?.[id], 'false'))
            payload.groups?.disable?.forEach(id => set('group', id, 'disabled', true))
            payload.groups?.enable?.forEach(id => set('group', id, 'disabled', false))

            // Widgets
            payload.widgets?.show?.forEach(id => set('widget', id, 'visible', true))
            payload.widgets?.hide?.forEach(id => set('widget', id, 'visible', false))
            payload.widgets?.disable?.forEach(id => set('widget', id, 'enabled', false))
            payload.widgets?.enable?.forEach(id => set('widget', id, 'enabled', true))

            if ('url' in payload) {
                if ('target' in payload) {
                    // Open the link in a new browser window or tab
                    window.open(payload.url, payload.target)
                } else {
                    // Open the link in the same window
                    window.location.href = payload.url
                }
            }
        }
        // a message that waits for navigation must not be overtaken by the next one
        let queue = Promise.resolve()
        this.$socket.on('ui-control:' + this.id, (msg) => {
            queue = queue.then(() => handle(msg)).catch(err => console.error(err))
        })
    },
    unmounted () {
        this.$socket.off('ui-control')
    },
    methods: {
        sendsChanges () {
            // only the "all" and "change" outputs use page and tab changes (older nodes have no events setting)
            const events = this.props.events
            return !events || events === 'all' || events === 'change'
        },
        tabChanged (tab) {
            if (!tab || tab.pageId !== this.$route.meta.id || !this.sendsChanges()) {
                return
            }
            this.$socket.emit('ui-control', this.id, 'tab', {
                tab: tab.index,
                id: tab.id,
                name: tab.name,
                page: this.pages[tab.pageId].name
            })
        },
        routeChanged () {
            if (!this.sendsChanges()) {
                return
            }
            const pages = Object.values(this.pages).sort((a, b) => {
                return a.order - b.order
            })
            const index = pages.findIndex((p) => {
                return p.id === this.$route.meta.id
            })
            this.$socket.emit('ui-control', this.id, 'change', {
                page: index,
                name: this.pages[this.$route.meta.id].name
            })
        }
    }
}
</script>
