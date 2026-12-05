// Lancia dalla radice: node --test
// background.js usa `chrome` al top level e non si può importare: le funzioni
// degli ID DNR vengono estratte dal sorgente e valutate a parte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const bg = readFileSync(new URL("background.js", root), "utf8");

function pick(re) {
    const m = bg.match(re);
    assert.ok(m, `non trovato in background.js: ${re}`);
    return m[0];
}

const ids = vm.runInNewContext(`
    ${pick(/const PREVIEW_TAB_RULE_BASE = \d+;/)}
    ${pick(/const previewTabRuleId = .*;/)}
    ${pick(/const PREVIEW_SW_RULE_BASE = \d+;/)}
    ${pick(/const previewSwRuleId = .*;/)}
    ${pick(/const previewCookieRuleId = .*;/)}
    const apology = (tabId, r) => ${pick(/\(tabId % 100000\) \* 100 \+ Math\.floor\(Math\.random\(\) \* 100\) \+ \d+/).replace("Math.floor(Math.random() * 100)", "r")};
    ({ previewTabRuleId, previewSwRuleId, previewCookieRuleId, apology });
`);

const MAX = 2 ** 31 - 1;
const range = (f, lo, hi) => [f(lo), f(hi)];

test("le fasce di ID DNR non si sovrappongono e stanno sotto 2^31-1", () => {
    // Per ogni fascia, il min e il max raggiungibili al variare di tabId
    const bands = {
        frame: [1, 1],
        apology: [ids.apology(0, 0), ids.apology(99999, 99)],
        tab: range(ids.previewTabRuleId, 0, 999999999),
        cookie: range(ids.previewCookieRuleId, 0, 99999999),
        sw: range(ids.previewSwRuleId, 0, 39999999),
    };
    const sorted = Object.entries(bands).sort((a, b) => a[1][0] - b[1][0]);
    for (const [name, [lo, hi]] of sorted) {
        assert.ok(lo >= 1 && hi <= MAX, `${name} fuori da [1, 2^31-1]: ${lo}..${hi}`);
    }
    for (let i = 1; i < sorted.length; i++) {
        const [pn, [, phi]] = sorted[i - 1];
        const [n, [lo]] = sorted[i];
        assert.ok(lo > phi, `${pn} (..${phi}) si sovrappone a ${n} (${lo}..)`);
    }
});

test("gli ID per scheda restano nella fascia anche con tabId enormi", () => {
    for (const tabId of [1, 123456789, 2 ** 31 - 1, 9e12]) {
        assert.ok(ids.previewTabRuleId(tabId) < 2000000000);
        const c = ids.previewCookieRuleId(tabId);
        assert.ok(c >= 2000000000 && c < 2100000000);
        const s = ids.previewSwRuleId(tabId);
        assert.ok(s >= 2100000000 && s <= MAX);
    }
});

// blocklist.js è uno script classico che scrive su globalThis
const sandbox = {};
vm.runInNewContext(readFileSync(new URL("blocklist.js", root), "utf8"), Object.assign(sandbox, { globalThis: sandbox, URL }));
const { isCompletelyBlocked, hostMatchesSite, COMPLETELY_BLOCKED_SITES } = sandbox.prevueBlocklist;

test("hostMatchesSite confronta per etichetta, non per sottostringa", () => {
    assert.equal(hostMatchesSite("worldbank.org", "bank."), false);
    assert.equal(hostMatchesSite("bank.example.it", "bank."), true);
    assert.equal(hostMatchesSite("online.bank.example.it", "bank."), true);
    assert.equal(hostMatchesSite("kazoom.us", "zoom.us"), false);
    assert.equal(hostMatchesSite("us02web.zoom.us", "zoom.us"), true);
    assert.equal(hostMatchesSite("zoom.us", "zoom.us"), true);
});

test("isCompletelyBlocked", () => {
    assert.ok(COMPLETELY_BLOCKED_SITES.includes("claude.ai"));
    assert.equal(isCompletelyBlocked("https://claude.ai/chat"), true);
    assert.equal(isCompletelyBlocked("https://notclaude.ai/"), false);
    assert.equal(isCompletelyBlocked("not a url"), true);
    assert.equal(isCompletelyBlocked(""), true);
    // Un numero di versione nel percorso non deve far scattare pattern IP
    assert.equal(isCompletelyBlocked("https://github.com/x/y/releases/tag/v10.0.1"), false);
});
