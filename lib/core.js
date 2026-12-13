// Pure, environment-independent logic. No chrome.* calls here so it can be tested in Node.


export const AUTHORIZE_RE = /^https:\/\/(?:(?:canary|ptb)\.)?discord\.com\/oauth2\/authorize(?:[/?#]|$)/;

// Match patterns used to filter tab events so the background only wakes for relevant tabs.
export const TAB_URL_FILTER = [
  "https://discord.com/oauth2/authorize*",
  "https://canary.discord.com/oauth2/authorize*",
  "https://ptb.discord.com/oauth2/authorize*"
];

export const isAuthorizeUrl = (url) => typeof url === "string" && AUTHORIZE_RE.test(url);

export const unique = (list) => [...new Set(list.filter(Boolean))];

export function parseScopes(url) {
  try {
    const raw = new URL(url).searchParams.get("scope");
    return raw ? unique(raw.trim().split(/\s+/)) : [];
  } catch {
    return [];
  }
}

// Identifies "the same OAuth request" regardless of its scope list, so we can
// remember what the site originally asked for across our own redirects.
export function flowKeyOf(url) {
  const u = new URL(url);
  u.searchParams.delete("scope");
  u.searchParams.sort();
  return `${u.origin}${u.pathname}?${u.searchParams.toString()}`;
}

export function withScopes(url, scopes) {
  const u = new URL(url);
  u.searchParams.set("scope", unique(scopes).join(" "));
  return u.toString();
}

/**
 * Decides what a page should look like.
 * - scopes:     what the URL currently requests
 * - original:   what the site asked for across this flow (survives our redirects)
 * - finalScopes: what the URL should request after applying preferences
 * - removed:    original scopes not present in finalScopes
 * - target:     URL to navigate to, or null when nothing needs to change
 * - snapshot:   value to persist for the next evaluation of this tab
 */
export function planRewrite({ url, disabled, paused, previous }) {
  const scopes = parseScopes(url);
  const flowKey = flowKeyOf(url);
  const sameFlow = Boolean(previous) && previous.flowKey === flowKey;
  const original = unique([...(sameFlow ? previous.original : []), ...scopes]);

  let finalScopes = scopes;
  if (!paused && scopes.length) {
    const kept = scopes.filter((scope) => !disabled.has(scope));
    // Never strip everything; an empty scope list would just produce an error page.
    if (kept.length) finalScopes = kept;
  }

  const removed = original.filter((scope) => !finalScopes.includes(scope));
  const target = finalScopes.length !== scopes.length ? withScopes(url, finalScopes) : null;

  return {
    scopes,
    original,
    finalScopes,
    removed,
    target,
    snapshot: { flowKey, original }
  };
}

