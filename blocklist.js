// Blacklist condivisa: caricata come content script prima di prevue.js
// (manifest) e importata da background.js. Script classico che scrive su
// globalThis (non `export`): così lo stesso file vale nei due contesti e
// una reiniezione con executeScript non ridichiara nessun const.
globalThis.prevueBlocklist = (() => {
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
    // kazoom.us, ecc.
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

    return { COMPLETELY_BLOCKED_SITES, isCompletelyBlocked, hostMatchesSite };
})();
