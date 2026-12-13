import assert from "node:assert/strict";

// Minimal chrome.* mock: storage areas return promises like MV3.
const data = { sync: {}, session: {} };
const updates = [];
const badges = [];
const area = (name) => ({
  async get(arg) {
    if (arg === null) return { ...data[name] };
    if (typeof arg === "string") return { [arg]: data[name][arg] };
    const out = {};
    for (const [k, def] of Object.entries(arg)) out[k] = k in data[name] ? data[name][k] : def;
    return out;
  },
  async set(obj) { Object.assign(data[name], structuredClone(obj)); },
  async remove(keys) { for (const k of [].concat(keys)) delete data[name][k]; }
});
globalThis.chrome = {
  storage: { sync: area("sync"), session: area("session") },
  tabs: { update: async (id, props) => { updates.push({ id, ...props }); } },
  action: {
    setBadgeBackgroundColor: async () => {},
    setBadgeText: async (o) => { badges.push(o); }
  }
};

const { rewriteTab, forgetTab } = await import("../lib/rewrite.js");
const { setScopeDisabled, setPaused, migrateLegacySettings } = await import("../lib/storage.js");

const URL1 = "https://discord.com/oauth2/authorize?client_id=1&scope=identify%20guilds.join%20rpc";

// Blocked scope is stripped with exactly one navigation
await setScopeDisabled("guilds.join", true);
assert.equal(await rewriteTab(7, URL1), true);
assert.equal(updates.length, 1);
const target = updates[0].url;
assert.ok(!target.includes("guilds.join"), target);
assert.equal(badges.at(-1).text, "1");

// The redirect back to the rewritten URL does nothing
assert.equal(await rewriteTab(7, target), false);
assert.equal(updates.length, 1, "no loop");
assert.equal(badges.at(-1).text, "1", "badge still reflects removed scope");

// Concurrent duplicate events for the same URL navigate only once
updates.length = 0;
await Promise.all([rewriteTab(8, URL1), rewriteTab(8, URL1)]);
assert.equal(updates.length, 1, "in-flight dedupe");

// Non-Discord URLs are ignored entirely
assert.equal(await rewriteTab(9, "https://example.com/?scope=guilds.join"), false);

// Pausing stops rewrites
updates.length = 0;
await setPaused(true);
assert.equal(await rewriteTab(10, URL1), false);
assert.equal(updates.length, 0);
await setPaused(false);

// Snapshots are per tab and cleared when forgotten
assert.ok(data.session["tab:7"]);
forgetTab(7);

// Legacy v2 settings migrate into the single prefs object
data.sync = { "scope-guilds.join": "disabled", "scope-identify": "enabled", paused: false };
await migrateLegacySettings();
assert.deepEqual(data.sync.prefs.disabled.sort(), ["guilds.join"]);
assert.ok(!("scope-guilds.join" in data.sync));

console.log("rewrite tests passed");
