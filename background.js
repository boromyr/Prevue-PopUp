// Background script ottimizzato per Prevue v3 - Blacklist Completa
chrome.manifest = chrome.runtime.getManifest();
console.log(`Loaded Prevue v${chrome.manifest.version} at ${new Date()}`);

// BLACKLIST COMPLETA - Disabilitazione totale dell'estensione
const COMPLETELY_BLOCKED_SITES = [
    // Siti TI e sviluppo che causano problemi di prestazioni
    "webench.ti.com",
    "github1s.com",
    // "lcsc.com",
    "claude.ai",
    "tonestack.yuriturov.com",
    "altium.com",
    "kicad.org",
    "github.dev",
    "codepen.io",
    "codesandbox.io",

    // Ambienti di sviluppo locali
    "localhost",
    "127.0.0.1",
    "0.0.0.0",
    "::1",
    "192.168.",
    "10.0.",
    "172.16.",

    // Pagine browser interne
    "chrome://",
    "chrome-extension://",
    "moz-extension://",
    "opera://",
    "edge://",
    "about:",
    "data:",
    "javascript:",
    "file://",

    // Store e marketplace
    "chrome.google.com",
    "addons.mozilla.org",
    "microsoftedge.microsoft.com",
    "opera.com/addons",

    // Siti finanziari e sicurezza
    "bank.",
    "secure.",
    "pay.",
    "payment.",
    "checkout.",
    "paypal.com",
    "stripe.com",

    // Piattaforme video/streaming pesanti
    "netflix.com",
    "hulu.com",
    "disney.com",
    "primevideo.com",
    "amazon.com/gp/video",
    "twitch.tv",
    "vimeo.com",
    "tiktok.com",

    // Applicazioni CAD e design pesanti
    "maps.google.com",
    "earth.google.com",
    "colab.research.google.com",
    "figma.com",
    "canva.com",
    "miro.com",
    "sketch.com",
    "invisionapp.com",

    // Webmail e suite office
    "mail.google.com",
    "outlook.live.com",
    "outlook.office.com",
    "docs.google.com",
    "sheets.google.com",
    "slides.google.com",
    "office.com",

    // Social media pesanti
    "web.whatsapp.com",
    "discord.com",
    "slack.com",
    "teams.microsoft.com",
    "zoom.us",
    "meet.google.com",

    // Gaming e piattaforme interactive
    "steam.com",
    "roblox.com",
    "minecraft.net",

    // Siti di trading e finanza
    "tradingview.com",
    "binance.com",
    "coinbase.com",
    "kraken.com",

    // IDE online e coding platforms
    "replit.com",
    "stackblitz.com",
    "gitpod.io",
    "vs.dev"
];

// SITI CHE RICHIEDONO COOKIE DI TERZE PARTI DENTRO L'IFRAME DI ANTEPRIMA
// AliExpress usa un token anti-bot MTOP (_m_h5_tk) che vive in un cookie.
// Dentro l'anteprima la pagina è in un contesto cross-origin (top-level =
// chrome-extension://), quindi i suoi cookie sono di terze parti e vengono
// bloccati: l'handshake del token non si completa mai e la pagina mostra
// "FAIL_SYS_TOKEN_EMPTY::令牌为空". Registriamo un'eccezione contentSettings
// per consentire i cookie di terze parti di questi domini in QUALSIASI
// contesto top-level (secondaryPattern di default = tutti gli URL).
const THIRD_PARTY_COOKIE_ALLOW_PATTERNS = [
    "https://*.aliexpress.com/*",
    "https://*.aliexpress.us/*",
    "https://*.alicdn.com/*",
    "https://*.alibaba.com/*",
];

function allowThirdPartyCookiesForEmbeddedSites() {
    if (!chrome.contentSettings || !chrome.contentSettings.cookies) {
        console.log("contentSettings.cookies non disponibile: skip");
        return;
    }

    THIRD_PARTY_COOKIE_ALLOW_PATTERNS.forEach((primaryPattern) => {
        chrome.contentSettings.cookies
            .set({
                primaryPattern, // dominio che imposta il cookie
                setting: "allow", // secondaryPattern (top-level) di default = tutti
                scope: "regular",
            })
            .then(() => {
                console.log(`Third-party cookies allowed for ${primaryPattern}`);
            })
            .catch((err) => {
                console.log(
                    `Failed to allow third-party cookies for ${primaryPattern}:`,
                    err.message
                );
            });
    });
}

// Applica l'eccezione all'avvio del service worker
allowThirdPartyCookiesForEmbeddedSites();

// ============================================================================
// RIMOZIONE HEADER ANTI-EMBEDDING — SOLO PER LE ANTEPRIME
// ============================================================================
// X-Frame-Options e Content-Security-Policy (frame-ancestors) fanno mostrare
// "rifiutato la connessione" dentro l'iframe dell'anteprima, quindi vanno
// tolti. Prima lo faceva rules.json su TUTTI gli iframe di TUTTI i siti, per
// sempre: un indebolimento della protezione anti-clickjacking del web intero.
// Ora la rimozione è limitata alle anteprime, in due parti:
//
//  1. PREVIEW_FRAME_RULE — regola DINAMICA sempre attiva, ma solo per le
//     richieste avviate da questa estensione (initiatorDomains = ID
//     dell'estensione). È iframe.js, dentro prevue.html, ad avviare il
//     caricamento del sito: il primo caricamento e tutti i suoi redirect
//     (l'initiator non cambia lungo la catena) sono coperti. Nessun'altra
//     pagina ha come initiator chrome-extension://<questo id>.
//     Dinamica e non statica perché l'ID non è noto in rules.json; ed è
//     registrata una volta e persiste, quindi niente race con la prima
//     anteprima (era il problema del vecchio toggle per-anteprima del
//     ruleset statico: updateEnabledRulesets non è affidabile per la
//     richiesta subito successiva).
//
//  2. Regola di SESSIONE per scheda (setupPreviewHeaders) — le navigazioni
//     successive DENTRO l'anteprima (clic su un link del sito) hanno come
//     initiator il sito stesso, non l'estensione, e la regola 1 non le
//     vede. DNR non sa filtrare per frame, quindi si limita alla scheda e
//     solo finché l'anteprima è aperta: tolta alla chiusura
//     (teardownNavigationBlock), alla navigazione della pagina e alla
//     chiusura della scheda.
//
// In entrambe:
//   - resourceTypes: ["sub_frame"] — questi header contano solo per i
//     documenti incorniciati.
//   - cross-origin-embedder-policy NON va rimosso. Una pagina che invia
//     COEP: require-corp (tipicamente l'interstiziale "Verifying you are
//     human" di Cloudflare) può incorporare un iframe cross-origin solo se
//     anche quell'iframe invia COEP. Il widget Turnstile lo invia:
//     rimuoverglielo faceva rifiutare l'iframe al genitore e il captcha non
//     compariva mai. Per l'anteprima non serve: prevue.html non imposta COEP.
//
// rules.json ora contiene solo le eccezioni 'allow' per Cloudflare
// (priorità 2): valgono anche contro la regola di scheda.
const PREVIEW_FRAME_RULE_ID = 1;
const PREVIEW_TAB_RULE_BASE = 1000000000; // + tabId: lontano dagli id del redirect
const REMOVE_FRAMING_HEADERS = {
    type: "modifyHeaders",
    responseHeaders: [
        { header: "x-frame-options", operation: "remove" },
        { header: "content-security-policy", operation: "remove" },
    ],
};

const previewTabRuleId = (tabId) => PREVIEW_TAB_RULE_BASE + (tabId % PREVIEW_TAB_RULE_BASE);

// Tutte le modifiche alle regole passano da qui, in ordine. Senza coda,
// chiusura e riapertura ravvicinate (il dragstart chiude l'anteprima
// precedente subito prima di aprire la nuova) si accavallavano: il
// teardown leggeva le regole DOPO che la nuova anteprima aveva aggiunto la
// sua, e la cancellava.
let ruleQueue = Promise.resolve();
function queueRuleUpdate(task) {
    ruleQueue = ruleQueue.then(task).catch((err) => {
        console.log("[Prevue] Aggiornamento regole DNR fallito:", err?.message);
    });
    return ruleQueue;
}

async function ensureCspRulesetEnabled() {
    if (!chrome.declarativeNetRequest) return;
    try {
        // Ruleset statico: ormai solo le eccezioni per Cloudflare
        await chrome.declarativeNetRequest.updateEnabledRulesets({
            enableRulesetIds: ["cloudflare-allow"],
        });
        // Remove + add nella stessa chiamata: idempotente, e aggiorna la
        // regola se cambia tra una versione e l'altra.
        await chrome.declarativeNetRequest.updateDynamicRules({
            removeRuleIds: [PREVIEW_FRAME_RULE_ID],
            addRules: [{
                id: PREVIEW_FRAME_RULE_ID,
                priority: 1,
                action: REMOVE_FRAMING_HEADERS,
                condition: {
                    initiatorDomains: [chrome.runtime.id],
                    resourceTypes: ["sub_frame"],
                },
            }],
        });
    } catch (err) {
        console.log("[Prevue] Attivazione regole anti-embedding fallita:", err.message);
    }
}

// Siti con service worker (PWA, es. cloud.orcaslicer.com): la navigazione
// dell'iframe la serve il SW col suo fetch(), che per DNR non e' sub_frame ne'
// legato alla scheda (tabId -1). Senza questa regola X-Frame-Options resta e
// l'anteprima "rifiuta la connessione". Limitata al dominio dell'anteprima e
// alla sua durata.
// Fascia separata da previewCookieRuleId (2000000000..2099999999): con lo
// stesso ID syncPreviewCookies cancellava/sovrascriveva questa regola.
// Massimo ID DNR = 2^31-1.
const PREVIEW_SW_RULE_BASE = 2100000000;
const previewSwRuleId = (tabId) => PREVIEW_SW_RULE_BASE + (tabId % 40000000);

function setupPreviewHeaders(tabId, url) {
    const id = previewTabRuleId(tabId);
    const swId = previewSwRuleId(tabId);
    let host = null;
    try { host = new URL(url).hostname; } catch { }
    const addRules = [{
        id,
        priority: 1,
        action: REMOVE_FRAMING_HEADERS,
        condition: { tabIds: [tabId], resourceTypes: ["sub_frame"] },
    }];
    if (host) addRules.push({
        id: swId,
        priority: 1,
        action: REMOVE_FRAMING_HEADERS,
        condition: {
            // Verificato su Edge: initiatorDomains/resourceTypes non combaciano
            // con il fetch del SW; serve il dominio della richiesta.
            tabIds: [chrome.tabs.TAB_ID_NONE],
            requestDomains: [host],
        },
    });
    return queueRuleUpdate(() => chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [id, swId],
        addRules,
    }));
}

function removePreviewHeaders(tabId) {
    return queueRuleUpdate(() => chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [previewTabRuleId(tabId), previewSwRuleId(tabId)],
    }));
}

// Regole di sessione aggiunte in QUESTA vita del service worker: il cleanup
// all'avvio non deve toccarle. Senza questo set c'è una race: se il worker si
// risveglia proprio per un setupImprobableApology, cleanupStaleRules (asincrono)
// può cancellare la regola appena aggiunta, disattivando la protezione
// anti-frame-busting per quell'anteprima.
const sessionRulesAddedThisLifetime = new Set();

// Pulizia stato residuo all'avvio:
//  - regole DINAMICHE lasciate da versioni sperimentali precedenti (tutte
//    tranne PREVIEW_FRAME_RULE);
//  - redirect #prevue:sorry (anti frame-busting) rimasti appesi: potevano
//    "colare" se il service worker MV3 veniva terminato prima del suo
//    cleanup a 10s, redirezionando ogni navigazione della scheda.
// Le regole header per scheda NON si toccano: il worker si riavvia anche
// con un'anteprima aperta (dopo ~30s di inattività) e toglierle romperebbe
// i link cliccati dentro di essa. Si puliscono da sole a chiusura
// dell'anteprima, navigazione della pagina o chiusura della scheda.
function cleanupStaleRules() {
    if (!chrome.declarativeNetRequest) return;
    return queueRuleUpdate(async () => {
        const dynamic = await chrome.declarativeNetRequest.getDynamicRules();
        const staleDynamic = dynamic
            .map((r) => r.id)
            .filter((id) => id !== PREVIEW_FRAME_RULE_ID);
        if (staleDynamic.length) {
            await chrome.declarativeNetRequest.updateDynamicRules({
                removeRuleIds: staleDynamic,
            });
            console.log("[Prevue] Rimosse regole dinamiche residue:", staleDynamic.length);
        }
        const session = await chrome.declarativeNetRequest.getSessionRules();
        const staleIds = session
            .filter((r) => r.action?.type === "redirect")
            .map((r) => r.id)
            .filter((id) => !sessionRulesAddedThisLifetime.has(id));
        if (staleIds.length) {
            await chrome.declarativeNetRequest.updateSessionRules({
                removeRuleIds: staleIds,
            });
            console.log("[Prevue] Rimosse regole di sessione residue:", staleIds.length);
        }
    });
}

ensureCspRulesetEnabled();
cleanupStaleRules();

// Cache ottimizzata con cleanup automatico
const lastInjectionTime = new Map();
const MIN_INJECTION_INTERVAL = 3000; // Ridotto a 3 secondi

// Throttling migliorato
let isReinjectingEverywhere = false;
const activeInjections = new Set();
const MAX_CONCURRENT_INJECTIONS = 3; // Ridotto per prestazioni

// FUNZIONE PRINCIPALE: Controllo blacklist completa
function isCompletelyBlocked(url) {
    if (!url || typeof url !== "string") return true;

    const lowercaseUrl = url.toLowerCase();

    let hostname;
    try {
        hostname = new URL(lowercaseUrl).hostname;
    } catch (e) {
        return true; // URL non parsabile: blocca per sicurezza
    }

    return COMPLETELY_BLOCKED_SITES.some((site) => {
        // Pattern di protocollo ("chrome://", "about:"): confronto sul prefisso
        if (site.includes("://") || site.endsWith(":")) {
            return lowercaseUrl.startsWith(site);
        }
        // Pattern con percorso ("amazon.com/gp/video"): confronto sull'URL intero
        if (site.includes("/")) {
            return lowercaseUrl.includes(site);
        }
        // Pattern dominio/IP: confronto sul SOLO hostname. Prima si cercava
        // nell'intero URL e pattern come "10.0." bloccavano per errore pagine
        // con numeri di versione nel percorso (es. .../releases/tag/v10.0.1).
        return hostMatchesSite(hostname, site);
    });
}

// Confronto con confine di etichetta, non sottostringa: con includes()
// "bank." bloccava worldbank.org, "secure." insecure.org, "zoom.us"
// kazoom.us, ecc. Stessa funzione in prevue.js.
//   - "bank." / "192.168." (finiscono col punto): prefisso dell'host o di
//     una sua etichetta → bank.x.it, online.bank.x.it, 192.168.1.6
//   - "vimeo.com": il dominio stesso o un suo sottodominio
function hostMatchesSite(hostname, site) {
    const host = hostname.replace(/^\[|\]$/g, ""); // IPv6: "[::1]" → "::1"
    if (site.endsWith(".")) {
        return host.startsWith(site) || host.includes("." + site);
    }
    return host === site || host.endsWith("." + site);
}

// Injection ottimizzata con controllo blacklist
async function injectPrevue(tabId, includingCss = false) {
    const lastTime = lastInjectionTime.get(tabId);
    const now = Date.now();

    if (lastTime && now - lastTime < MIN_INJECTION_INTERVAL) {
        console.log(`Skipping injection for tab ${tabId} - too recent`);
        return false;
    }

    if (activeInjections.has(tabId)) {
        console.log(`Skipping injection for tab ${tabId} - already in progress`);
        return false;
    }

    try {
        activeInjections.add(tabId);
        lastInjectionTime.set(tabId, now);

        // Verifica esistenza tab
        const tab = await chrome.tabs.get(tabId).catch(() => null);
        if (!tab) {
            console.log(`Tab ${tabId} no longer exists`);
            return false;
        }

        // CONTROLLO BLACKLIST COMPLETA
        if (isCompletelyBlocked(tab.url)) {
            console.log(`Tab ${tabId} is completely blocked: ${tab.url}`);
            return false;
        }

        // Inietta CSS se richiesto
        if (includingCss && chrome.manifest.content_scripts[0].css) {
            await chrome.scripting
                .insertCSS({
                    target: { tabId, allFrames: false },
                    files: chrome.manifest.content_scripts[0].css,
                })
                .catch((err) => {
                    console.log(`CSS injection failed for tab ${tabId}:`, err.message);
                });
        }

        // Inietta JavaScript
        await chrome.scripting.executeScript({
            target: { tabId, allFrames: false },
            files: chrome.manifest.content_scripts[0].js,
        });

        console.log(`Successfully injected Prevue into tab ${tabId}: ${tab.url}`);
        return true;
    } catch (error) {
        console.log(`Injection failed for tab ${tabId}:`, error.message);
        return false;
    } finally {
        activeInjections.delete(tabId);
    }
}

// Reiniezione ottimizzata con filtro blacklist
async function reinjectPrevueEverywhere(includingCss = false) {
    if (isReinjectingEverywhere) {
        console.log("Reinjetion already in progress, skipping...");
        return;
    }

    isReinjectingEverywhere = true;
    console.log("Starting reinjetion everywhere with blacklist filter...");

    try {
        const windows = await chrome.windows.getAll({ populate: true });
        const validTabs = [];

        // Filtra tab valide con controllo blacklist
        for (const win of windows) {
            for (const tab of win.tabs) {
                if (
                    tab.status === "complete" &&
                    tab.url?.length &&
                    /^(https?|file|[a-z]+-extension):/i.test(tab.url) &&
                    !isCompletelyBlocked(tab.url) // FILTRO BLACKLIST
                ) {
                    validTabs.push(tab.id);
                }
            }
        }

        console.log(`Found ${validTabs.length} valid tabs for injection (blacklist filtered)`);

        // Injection in batch ridotti
        const batchSize = MAX_CONCURRENT_INJECTIONS;
        for (let i = 0; i < validTabs.length; i += batchSize) {
            const batch = validTabs.slice(i, i + batchSize);
            const promises = batch.map((tabId) =>
                injectPrevue(tabId, includingCss).catch((err) => {
                    console.log(`Batch injection failed for tab ${tabId}:`, err.message);
                    return false;
                })
            );

            await Promise.allSettled(promises);

            // Pausa più lunga tra batch
            if (i + batchSize < validTabs.length) {
                await new Promise((resolve) => setTimeout(resolve, 200));
            }
        }
    } catch (error) {
        console.error("Error during reinjetion everywhere:", error);
    } finally {
        isReinjectingEverywhere = false;
        console.log("Reinjetion everywhere completed");
    }
}

// Rate limiting più aggressivo
const messageRateLimiter = new Map();
const MESSAGE_RATE_LIMIT = 200; // Aumentato a 200ms


chrome.runtime.onMessage.addListener((req, sender, respond) => {
    const tabId = sender.tab?.id;
    // Pagina di challenge anti-bot nell'anteprima: se è appena passato un
    // redirect di verifica (POST → 3xx con Set-Cookie), il browser l'ha
    // seguito prima che i cookie fossero reimpostati come SameSite=None e
    // il sito ha riproposto il challenge. Attendo i cookie e rimando il
    // frame alla destinazione (una volta sola per destinazione).
    if (req.action === "prevueChallengePage") {
        const key = `${tabId}:${sender.frameId}`;
        const v = challengeVerifications.get(key);
        if (!v || Date.now() - v.time > 30000 || v.used) {
            respond({});
            return false;
        }
        v.used = true;
        v.done.then(() => respond({ reload: v.target }));
        return true;
    }
    const messageKey = `${req.action}_${tabId}`;
    const now = Date.now();
    const lastTime = messageRateLimiter.get(messageKey);

    // Rate limiting per messaggi frequenti
    if (["reportingIframeUrl", "pressedEscape"].includes(req.action)) {
        if (lastTime && now - lastTime < MESSAGE_RATE_LIMIT) {
            respond({ error: "Rate limited" });
            return true;
        }
        messageRateLimiter.set(messageKey, now);
    }

    if (req.action === "rememberUrl") {
        if (req.url && typeof req.url === "string" && !isCompletelyBlocked(req.url)) {
            chrome.history.addUrl({ url: req.url }).catch((err) => {
                console.log("Failed to add URL to history:", err.message);
            });
        }
    } else if (req.action === "setupImprobableApology") {
        // Protezione contro frame-busting via top-navigation.
        // Per la maggior parte dei siti il sandbox sull'iframe basta (vedi prevue.js),
        // ma alcuni casi (YouTube, dove il sandbox è disattivato per far funzionare EME)
        // hanno bisogno di protezione a livello rete: registriamo una regola di
        // sessione che redireziona QUALSIASI navigazione main_frame del tab corrente
        // a sé stesso con #prevue:sorry, neutralizzando i tentativi di top.location = url.
        // CRITICO: respond() solo dopo updateSessionRules.then(), altrimenti prevue.js
        // apre l'iframe prima che la regola sia attiva e il framebust passa.
        if (!tabId) {
            respond({ success: true });
            return true;
        }
        // +1 per garantire id >= 1 (DNR rifiuta l'id 0, possibile se
        // tabId % 100000 === 0 e il random è 0)
        const ruleId = (tabId % 100000) * 100 + Math.floor(Math.random() * 100) + 1;
        // Registrata PRIMA della chiamata async: protegge dalla race con
        // cleanupStaleRules all'avvio del service worker.
        sessionRulesAddedThisLifetime.add(ruleId);
        const condition = {
            urlFilter: "*",
            tabIds: [tabId],
            resourceTypes: ["main_frame"],
        };
        // Le navigazioni avviate dalla pagina stessa (clic su un link, JS del
        // sito, es. i risultati di Google) NON vanno bloccate: il frame-busting
        // da neutralizzare parte dal sito DENTRO l'anteprima, che ha un altro
        // initiator. Senza questa esclusione, cliccare un link con l'anteprima
        // aperta (o appena chiusa: teardownNavigationBlock è asincrono e perde
        // la corsa con la navigazione) ricaricava la pagina con #prevue:sorry.
        try {
            const tabHost = new URL(sender.tab?.url || "").hostname;
            if (tabHost) condition.excludedInitiatorDomains = [tabHost];
        } catch (e) { }
        queueRuleUpdate(() => chrome.declarativeNetRequest
            .updateSessionRules({
                addRules: [{
                    id: ruleId,
                    priority: 1,
                    action: {
                        type: "redirect",
                        redirect: { url: (sender.tab?.url || "about:blank") + "#prevue:sorry" },
                    },
                    condition,
                }],
            })
            .then(() => respond({ success: true, ruleId }))
            .catch((err) => {
                console.log("setupImprobableApology failed:", err.message);
                respond({ success: true });
            }));
        // Auto-cleanup di sicurezza: la regola viene rimossa dopo 10s anche se
        // teardownNavigationBlock non viene mai chiamato.
        setTimeout(() => {
            queueRuleUpdate(() => chrome.declarativeNetRequest
                .updateSessionRules({ removeRuleIds: [ruleId] }));
        }, 10000);
        return true;
    } else if (req.action === "setupPreviewHeaders") {
        if (!tabId) { respond({}); return false; }
        // I cookie del sito vanno nella regola PRIMA che l'iframe parta:
        // altrimenti la prima richiesta esce senza (es. pwsess di BunkerWeb)
        // e il sito mostra di nuovo la pagina di verifica.
        Promise.allSettled([
            setupPreviewHeaders(tabId, req.url),
            chrome.cookies && req.url ? syncPreviewCookies(tabId, req.url) : null,
        ]).then(() => respond({}));
        return true;
    } else if (req.action === "teardownNavigationBlock") {
        // Cleanup esplicito alla chiusura preview: rimuove tutte le regole di
        // sessione del tab corrente (redirect anti frame-busting e rimozione
        // header per le navigazioni dentro l'anteprima).
        if (tabId) {
            queueRuleUpdate(async () => {
                const rules = await chrome.declarativeNetRequest.getSessionRules();
                const idsToRemove = rules
                    .filter((r) => r.condition?.tabIds?.includes(tabId) || r.id === previewSwRuleId(tabId))
                    .map((r) => r.id);
                if (idsToRemove.length) {
                    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: idsToRemove });
                }
            });
        }
    } else if (req.action === "reinjectPrevueEverywhere") {
        reinjectPrevueEverywhere().catch((err) => {
            console.log("Reinjetion everywhere failed:", err.message);
        });
    } else if (req.action === "reinjectPrevueHere") {
        if (tabId) {
            injectPrevue(tabId).catch((err) => {
                console.log("Reinjetion here failed:", err.message);
            });
        }
    } else if (
        req.action === "reportingIframeUrl" &&
        req.url &&
        /^(https?|file|[a-z]+-extension):/i.test(req.url)
    ) {
        if (tabId && !isCompletelyBlocked(req.url)) {
            chrome.tabs.sendMessage(tabId, req).catch((err) => {
                console.log("Failed to send iframe URL message:", err.message);
            });
        }
    } else if (
        req.action === "prevueOpenFromFrame" &&
        typeof req.url === "string" &&
        /^https?:/i.test(req.url)
    ) {
        // Trigger partito dal sito dentro l'anteprima: lo gestisce solo la
        // pagina ospite (frame 0), che ricarica l'anteprima col nuovo link.
        if (tabId && sender.frameId !== 0 && !isCompletelyBlocked(req.url)) {
            chrome.tabs
                .sendMessage(tabId, { action: "prevueOpenFromFrame", url: req.url, type: req.type }, { frameId: 0 })
                .catch((err) => {
                    console.log("Failed to forward preview trigger:", err.message);
                });
        }
    } else if (req.action === "prevueAltUpForward") {
        // Alt+↑ con il mouse sull'anteprima ma focus nella pagina ospite:
        // a tutti i frame della scheda; risponde quello col mouse sopra.
        if (tabId && sender.frameId === 0) {
            chrome.tabs.sendMessage(tabId, { action: "prevueAltUpForward" }).catch(() => { });
        }
    } else if (req.action === "pressedEscape") {
        if (tabId) {
            chrome.tabs
                .sendMessage(tabId, { action: "pressedEscape" })
                .catch((err) => {
                    console.log("Failed to send escape message:", err.message);
                });
        }
    }

    respond({ success: true });
    return true;
});

// Gestione installazione
chrome.runtime.onInstalled.addListener(async function (details) {
    console.log("Extension installed/updated:", details.reason);

    // Riapplica l'eccezione cookie di terze parti (AliExpress ecc.)
    allowThirdPartyCookiesForEmbeddedSites();

    // Attiva il ruleset di rimozione header e ripulisce lo stato residuo
    ensureCspRulesetEnabled();
    cleanupStaleRules();

    if (details.reason === "install") {
        await chrome.tabs
            .create({
                url: chrome.runtime.getURL("/options.html"),
            })
            .catch((err) => {
                console.log("Failed to open options page:", err.message);
            });
    } else if (details.reason === "update") {
        console.log(
            `Updated from version ${details.previousVersion} to ${chrome.manifest.version}`
        );
    }

    // Reiniezione con delay più lungo
    setTimeout(() => {
        reinjectPrevueEverywhere(true).catch((err) => {
            console.log("Initial reinjetion failed:", err.message);
        });
    }, 2000); // Aumentato a 2 secondi

    return true;
});

// ============================================================================
// PDF NELL'ANTEPRIMA — togli il sandbox quando serve
// ============================================================================
// Edge blocca il viewer PDF dentro un iframe con sandbox ("Questa pagina è
// stata bloccata da Microsoft Edge"). prevue.js toglie il sandbox solo se
// l'URL finisce in .pdf, ma molti link a PDF non lo fanno: redirect dei
// risultati Google, URL di download, arxiv.org/pdf/…, ecc.
// Qui osserviamo la risposta REALE del frame dell'anteprima (dopo eventuali
// redirect): se è un PDF, o se Edge l'ha bloccata, chiediamo a prevue.js di
// ricaricarla senza sandbox.
const EXTENSION_ORIGIN = chrome.runtime.getURL("").replace(/\/$/, "");

// Siti da aprire SEMPRE senza sandbox, riconosciuti dal dominio FINALE (dopo
// i redirect di Bing, Google, ecc.). AllDataSheet: lo userscript "AllDataSheet
// PDF" mostra il datasheet in un iframe blob: col lettore di Edge, che il
// sandbox ereditato bloccherebbe; le navigazioni blob: non passano da
// webRequest, quindi qui si decide sulla pagina che lo ospita.
// Tenere allineato con la regex equivalente in prevue.js (openIframePopup).
const NO_SANDBOX_HOSTS = /(^|\.)alldatasheet[a-z]*\.[a-z.]+$/i;

// tabId -> Set di frameId dei frame prevue.html. Il frame del sito è figlio di
// prevue.html, e iframe.js ne avvia la navigazione: l'initiator della prima
// richiesta è quindi l'origine dell'estensione. Si memorizza il frame padre
// per riconoscere anche le navigazioni successive nello stesso frame (redirect
// via JS, link cliccati dentro l'anteprima), che hanno un altro initiator.
//
// La mappa è salvata anche in storage.session: il service worker MV3 viene
// terminato dopo ~30s di inattività e, solo in memoria, si perdeva. Un PDF
// aperto da un link DENTRO un'anteprima rimasta aperta più a lungo non
// veniva più riconosciuto (isInsidePrevue → false) e restava bloccato da Edge.
const prevueContainerFrames = new Map();
const PREVUE_FRAMES_KEY = "prevueContainerFrames";

// Unione, non sostituzione: gli eventi arrivati prima del caricamento hanno
// già aggiunto frame alla mappa.
const prevueFramesLoaded = (chrome.storage?.session
    ? chrome.storage.session.get(PREVUE_FRAMES_KEY)
    : Promise.resolve({})
).then((res) => {
    for (const [tabId, frameIds] of Object.entries(res[PREVUE_FRAMES_KEY] || {})) {
        let frames = prevueContainerFrames.get(+tabId);
        if (!frames) prevueContainerFrames.set(+tabId, (frames = new Set()));
        frameIds.forEach((id) => frames.add(id));
    }
}).catch(() => { });

function savePrevueFrames() {
    if (!chrome.storage?.session) return;
    const data = {};
    for (const [tabId, frames] of prevueContainerFrames) data[tabId] = [...frames];
    chrome.storage.session.set({ [PREVUE_FRAMES_KEY]: data }).catch(() => { });
}

function isInsidePrevue(details) {
    return prevueContainerFrames.get(details.tabId)?.has(details.parentFrameId) ?? false;
}

function unsandboxPreview(tabId, reason, url, pdf) {
    console.log(`[Prevue] ${reason} nell'anteprima, ricarico senza sandbox:`, url);
    chrome.tabs.sendMessage(tabId, { action: "prevueUnsandbox", pdf }).catch(() => { });
}

// "tabId:frameId" → { target, time, used, done } — vedi prevueChallengePage
const challengeVerifications = new Map();

// Cookie del sito in anteprima, iniettati con DNR. Rendere i cookie
// SameSite=None non basta: con i cookie di terze parti bloccati (o la
// prevenzione del monitoraggio) Edge non li manda comunque all'iframe, e un
// challenge anti-bot (BunkerWeb /pw-verify) restava in loop. Il jar vero
// (chrome.cookies, non soggetto a quei blocchi) viene copiato in un header
// Cookie per le richieste di quella scheda verso quel sito. Una regola per
// scheda (il sito dell'anteprima corrente); la toglie teardownNavigationBlock
// (regole con tabIds) o la navigazione/chiusura della scheda.
const previewCookieRuleId = (tabId) => 2000000000 + (tabId % 100000000);
const PREVIEW_COOKIE_TYPES = ["sub_frame", "xmlhttprequest", "script", "image", "media", "font", "stylesheet", "other"];

async function syncPreviewCookies(tabId, url) {
    let u;
    try { u = new URL(url); } catch { return; }
    if (!/^https?:$/.test(u.protocol)) return;
    const cookies = await chrome.cookies.getAll({ url: u.origin + "/" }).catch(() => []);
    const id = previewCookieRuleId(tabId);
    const header = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
    return queueRuleUpdate(() => chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [id],
        addRules: header ? [{
            id,
            priority: 2,
            action: {
                type: "modifyHeaders",
                requestHeaders: [{ header: "cookie", operation: "set", value: header }],
            },
            condition: { tabIds: [tabId], requestDomains: [u.hostname], resourceTypes: PREVIEW_COOKIE_TYPES },
        }] : [],
    }));
}

function removePreviewCookies(tabId) {
    return queueRuleUpdate(() => chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [previewCookieRuleId(tabId)],
    }));
}

function relaxPreviewCookie(url, header) {
    const [pair, ...attrs] = header.split(";").map((s) => s.trim());
    const eq = pair.indexOf("=");
    if (eq <= 0) return Promise.resolve();
    const cookie = {
        url,
        name: pair.slice(0, eq).trim(),
        value: pair.slice(eq + 1).trim(),
        // SameSite originale: i cookie arrivano al sito tramite la regola
        // DNR (syncPreviewCookies), non serve indebolirli. Si scrivono nel
        // jar perché Edge scarta i Set-Cookie Lax di un iframe cross-site.
        secure: url.startsWith("https://"),
    };
    for (const a of attrs) {
        const i = a.indexOf("=");
        const key = (i < 0 ? a : a.slice(0, i)).trim().toLowerCase();
        const val = i < 0 ? "" : a.slice(i + 1).trim();
        if (key === "samesite") {
            const v = val.toLowerCase();
            cookie.sameSite = v === "none" ? "no_restriction" : v === "strict" ? "strict" : "lax";
        } else if (key === "domain" && val) cookie.domain = val;
        else if (key === "path" && val) cookie.path = val;
        else if (key === "httponly") cookie.httpOnly = true;
        else if (key === "max-age" && /^-?\d+$/.test(val)) cookie.expirationDate = Date.now() / 1000 + +val;
        else if (key === "partitioned") return Promise.resolve();
        else if (key === "expires" && cookie.expirationDate === undefined) {
            const t = Date.parse(val);
            if (!isNaN(t)) cookie.expirationDate = t / 1000;
        }
    }
    // I prefissi __Host- vietano Domain
    if (cookie.name.startsWith("__Host-")) { delete cookie.domain; cookie.path = "/"; }
    return chrome.cookies.set(cookie).catch((err) =>
        console.log("[Prevue] Cookie anteprima non reimpostato:", cookie.name, err.message));
}

if (chrome.webRequest) {
    const subFrames = { urls: ["http://*/*", "https://*/*"], types: ["sub_frame"] };

    chrome.webRequest.onBeforeRequest.addListener((details) => {
        if (details.tabId < 0 || details.initiator !== EXTENSION_ORIGIN) return;
        let frames = prevueContainerFrames.get(details.tabId);
        if (!frames) prevueContainerFrames.set(details.tabId, (frames = new Set()));
        if (frames.has(details.parentFrameId)) return;
        frames.add(details.parentFrameId);
        // Dopo il caricamento, o si sovrascriverebbe lo storage con la sola
        // mappa parziale di questo risveglio.
        prevueFramesLoaded.then(savePrevueFrames);
    }, subFrames);

    chrome.webRequest.onHeadersReceived.addListener((details) => {
        prevueFramesLoaded.then(() => {
            if (!isInsidePrevue(details)) return;
            const contentType = details.responseHeaders
                ?.find((h) => h.name.toLowerCase() === "content-type")?.value || "";
            if (/\bpdf\b/i.test(contentType)) {
                unsandboxPreview(details.tabId, "PDF", details.url, true);
            } else if (NO_SANDBOX_HOSTS.test(new URL(details.url).hostname)) {
                unsandboxPreview(details.tabId, "Sito senza sandbox", details.url, false);
            }
        });
    }, subFrames, ["responseHeaders"]);

    // La pagina della scheda cambia: l'anteprima è sparita con lei. Si toglie
    // la regola header di scheda (altrimenti varrebbe per tutti gli iframe
    // della pagina successiva) e i frame prevue.html ormai morti.
    chrome.webRequest.onBeforeRequest.addListener((details) => {
        if (details.tabId < 0 || details.frameId !== 0) return;
        removePreviewHeaders(details.tabId);
        removePreviewCookies(details.tabId);
        prevueFramesLoaded.then(() => {
            if (prevueContainerFrames.delete(details.tabId)) savePrevueFrames();
        });
    }, { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] });

    // Cookie SameSite=Lax/Strict (o senza SameSite) impostati da un documento
    // nell'anteprima: il frame è cross-site rispetto alla scheda, quindi Edge
    // li scarta e comunque non li rimanderebbe. I challenge anti-bot (es.
    // BunkerWeb /pw-verify, cookie di sessione Lax) andavano in loop.
    // Li reimpostiamo come SameSite=None; Secure (solo https).
    if (chrome.cookies) {
        // Navigazione dell'anteprima verso un sito: copia subito i cookie che
        // il jar ha già (es. verifica superata prima nella scheda), così le
        // richieste successive del frame li hanno.
        chrome.webRequest.onBeforeRequest.addListener((details) => {
            if (details.tabId < 0) return;
            prevueFramesLoaded.then(() => {
                if (isInsidePrevue(details)) syncPreviewCookies(details.tabId, details.url);
            });
        }, subFrames);

        chrome.webRequest.onHeadersReceived.addListener((details) => {
            if (!details.url.startsWith("https://")) return;
            const cookies = (details.responseHeaders || [])
                .filter((h) => h.name.toLowerCase() === "set-cookie" && h.value);
            if (!cookies.length) return;
            prevueFramesLoaded.then(() => {
                if (!isInsidePrevue(details)) return;
                const relaxed = [];
                for (const h of cookies) {
                    for (const line of h.value.split("\n")) relaxed.push(relaxPreviewCookie(details.url, line));
                }
                const sets = [Promise.allSettled(relaxed).then(() => syncPreviewCookies(details.tabId, details.url))];
                const location = details.responseHeaders
                    .find((h) => h.name.toLowerCase() === "location")?.value;
                if (details.method === "POST" && details.statusCode >= 300 && details.statusCode < 400 && location) {
                    let target;
                    try { target = new URL(location, details.url).href; } catch { return; }
                    const key = `${details.tabId}:${details.frameId}`;
                    const prev = challengeVerifications.get(key);
                    // Stessa destinazione già ritentata: niente loop
                    if (prev?.target === target && prev.used && Date.now() - prev.time < 30000) return;
                    challengeVerifications.set(key, {
                        target, time: Date.now(), used: false,
                        done: Promise.allSettled(sets),
                    });
                }
            });
        }, subFrames, ["responseHeaders", "extraHeaders"]);
    }

    // Rete di sicurezza: qualunque altro blocco di Edge sul frame (PDF servito
    // con un Content-Type sbagliato, ecc.). prevue.js toglie il sandbox una
    // sola volta per anteprima, quindi niente loop.
    chrome.webRequest.onErrorOccurred.addListener((details) => {
        prevueFramesLoaded.then(() => {
            if (isInsidePrevue(details) && details.error === "net::ERR_BLOCKED_BY_CLIENT") {
                unsandboxPreview(details.tabId, "Frame bloccato", details.url, false);
            }
        });
    }, subFrames);
}

// Cleanup cache quando un tab viene chiuso
chrome.tabs.onRemoved.addListener((tabId) => {
    lastInjectionTime.delete(tabId);
    activeInjections.delete(tabId);
    removePreviewHeaders(tabId);
    removePreviewCookies(tabId);
    prevueFramesLoaded.then(() => {
        if (prevueContainerFrames.delete(tabId)) savePrevueFrames();
    });
});

// Cleanup periodico più aggressivo
setInterval(() => {
    const now = Date.now();
    const maxAge = 5 * 60 * 1000; // Ridotto a 5 minuti

    for (const [tabId, time] of lastInjectionTime) {
        if (now - time > maxAge) {
            lastInjectionTime.delete(tabId);
        }
    }

    for (const [key, time] of messageRateLimiter) {
        if (now - time > maxAge) {
            messageRateLimiter.delete(key);
        }
    }

    console.log(
        `Cleanup completed. Cache sizes: timing=${lastInjectionTime.size}, rateLimiter=${messageRateLimiter.size}`
    );
}, 3 * 60 * 1000); // Ogni 3 minuti

// Error handling globale
self.addEventListener("error", (event) => {
    console.error("Global error in background script:", event.error);
});

self.addEventListener("unhandledrejection", (event) => {
    console.error(
        "Unhandled promise rejection in background script:",
        event.reason
    );
    event.preventDefault();
});

console.log("Prevue background script loaded with complete blacklist protection");