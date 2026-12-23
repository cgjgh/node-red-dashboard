function getFirstEnabledPage (pages) {
    if (!pages) {
        return null
    }
    const enabled = Object.values(pages)
        .filter(p => p && p.type !== 'ui-link' && !p.disabled)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    return enabled.find(p => p.visible !== false) || enabled[0] || null
}

function resolveDisabledPageNavigation (to, from, pages) {
    const targetPage = to?.meta?.id ? pages?.[to.meta.id] : null
    if (!targetPage?.disabled) {
        return { allow: true }
    }
    if (from?.matched?.length > 0 && from.meta?.id !== to.meta.id && !pages?.[from.meta.id]?.disabled) {
        return { allow: false }
    }
    const fallback = getFirstEnabledPage(pages)
    if (fallback?.route?.path) {
        return { allow: false, redirect: fallback.route.path }
    }
    return { allow: false }
}

export { getFirstEnabledPage, resolveDisabledPageNavigation }

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { getFirstEnabledPage, resolveDisabledPageNavigation }
    module.exports.default = module.exports
}
