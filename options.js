let options = {
    target: 'both',
    targetLinkTypes: 'both',
    openPosition: 'auto',
    openAnimation: true,
    displayUrl: true,
    urlPosition: 'top',
    escCloseTrigger: true,
    outsideClickCloseTrigger: true,
    outsideScrollCloseTrigger: false,
    width: 50,
    widthUnit: '%',
    triggerOpenDelay: 50,
    triggerReleaseDelay: 400,
    // Solo il drag è implementato in prevue.js (hasDragTrigger); il formato
    // a lista resta per compatibilità con lo storage esistente.
    triggers: [{ key: '', action: 'drag' }],
}

// Restore the current settings or apply the defaults.
chrome.storage.sync.get(null).then(res => {
    options = { ...options, ...res }

    // Le versioni precedenti salvavano "links"/"images" per targetLinkTypes
    // (valori copiati per errore dal select "target"): prevue.js non li
    // riconosceva e con "Internal"/"External" non si apriva nessuna anteprima.
    options.targetLinkTypes = { links: 'internal', images: 'external' }[options.targetLinkTypes]
        || options.targetLinkTypes

    chrome.storage.sync.set(options)

    document.addEventListener('change', e => {
        const el = e.target

        if (el.id === 'dragTrigger') {
            options.triggers = el.checked ? [{ key: '', action: 'drag' }] : []
        } else if (el.tagName === 'SELECT') {
            options[el.name] = el.value
        } else if (el.tagName === 'INPUT' && el.name) {
            // Gli input numerici/testuali non emettono 'click' quando si
            // digita: senza questo ramo un valore scritto a mano (es. width)
            // non veniva mai salvato.
            options[el.name] = el.type === 'checkbox' ? el.checked : el.value
        } else {
            return
        }

        chrome.storage.sync.set(options)
    })

    document.addEventListener('click', e => {
        // Senza name (es. input di terze parti) si salverebbe una chiave ""
        if (e.target.tagName !== 'INPUT' || !e.target.name) return

        options[e.target.name] = e.target.type === 'checkbox' ? e.target.checked : e.target.value

        chrome.storage.sync.set(options)
    })

    updateInputValues()
})

const title = document.querySelector('h1')

title.innerHTML = title.innerHTML.replace(/\bv\b/, chrome.runtime.getManifest().version)

document.querySelector('#see-more').addEventListener('click', e => {
    e.target.closest('#changelog-wrapper').classList.add('expanded')
    e.target.remove()
})

document.querySelector('#watch-demo').addEventListener('click', e => {
    document.querySelector('#video-demo').style.display = 'block'
    document.querySelector('#video-demo video').play()
})

function updateInputValues () {
    Object.keys(options).map(option => {
        const input = document.querySelector(`[name="${option}"]`)

        if (! input) return

        if (input?.type === 'checkbox') {
            input.checked = options[option]
        } else {
            input.value = options[option]
        }
    })

    document.querySelector('#dragTrigger').checked =
        Object.values(options.triggers || {}).some(t => t?.action === 'drag')
}
