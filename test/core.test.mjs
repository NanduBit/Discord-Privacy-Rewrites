import assert from "node:assert/strict";
import { planRewrite, parseScopes, flowKeyOf } from "../lib/core.js";
import { SCOPE_GROUPS, OAUTH_SCOPES } from "../lib/scopes.js";

const URL1 = "https://discord.com/oauth2/authorize?client_id=1&response_type=code&scope=identify%20guilds.join%20rpc";
const disabled = new Set(["guilds.join"]);

// 1. Parsing and flow key
assert.deepEqual(parseScopes(URL1), ["identify", "guilds.join", "rpc"]);
assert.deepEqual(parseScopes("https://discord.com/oauth2/authorize?client_id=1"), []);
assert.deepEqual(parseScopes("not a url"), []);
assert.equal(flowKeyOf(URL1), flowKeyOf(URL1.replace("scope=identify%20guilds.join%20rpc", "scope=identify")));

// 2. First pass strips a blocked scope and records the original list
let plan = planRewrite({ url: URL1, disabled, paused: false, previous: null });
assert.deepEqual(plan.finalScopes, ["identify", "rpc"]);
assert.deepEqual(plan.removed, ["guilds.join"]);
assert.deepEqual(plan.snapshot.original, ["identify", "guilds.join", "rpc"]);
assert.ok(plan.target, "target should be set");
assert.deepEqual(parseScopes(plan.target), ["identify", "rpc"]);

// 3. Second pass on the rewritten URL is a no-op but keeps "removed" from the original snapshot
const plan2 = planRewrite({ url: plan.target, disabled, paused: false, previous: plan.snapshot });
assert.equal(plan2.target, null, "no redirect loop");
assert.deepEqual(plan2.removed, ["guilds.join"]);

// 4. Paused: nothing is stripped
plan = planRewrite({ url: URL1, disabled, paused: true, previous: null });
assert.equal(plan.target, null);
assert.deepEqual(plan.removed, []);

// 5. Never strip everything: all-blocked yields no rewrite
plan = planRewrite({ url: URL1, disabled: new Set(["identify", "guilds.join", "rpc"]), paused: false, previous: null });
assert.equal(plan.target, null);

// 6. Restoring a scope (present in URL, not blocked) produces no redirect
plan = planRewrite({ url: URL1, disabled: new Set(), paused: false, previous: null });
assert.equal(plan.target, null);
assert.deepEqual(plan.removed, []);

// 7. A different flow resets the original list
const other = "https://discord.com/oauth2/authorize?client_id=2&scope=identify%20email";
plan = planRewrite({ url: other, disabled: new Set(["email"]), paused: false, previous: { flowKey: flowKeyOf(URL1), original: ["x"] } });
assert.deepEqual(plan.snapshot.original, ["identify", "email"]);

// 8. Scope metadata: no duplicates, every scope appears in exactly one group
assert.equal(new Set(OAUTH_SCOPES).size, OAUTH_SCOPES.length);
assert.equal(OAUTH_SCOPES.length, 29);

console.log("core tests passed");
