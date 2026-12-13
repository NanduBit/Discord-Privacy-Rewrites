// Grouped so the popup and userscript can present scopes by purpose.
export const SCOPE_GROUPS = [
  {
    id: "identity",
    label: "Identity",
    scopes: ["identify", "identify.premium", "email", "connections", "relationships.read"]
  },
  {
    id: "servers",
    label: "Servers",
    scopes: ["guilds", "guilds.join", "guilds.members.read", "bot", "webhook.incoming"]
  },
  {
    id: "messages",
    label: "Messages & DMs",
    scopes: ["messages.read", "dm_channels.read", "gdm.join"]
  },
  {
    id: "activity",
    label: "Activity, voice & RPC",
    scopes: [
      "activities.read",
      "activities.write",
      "voice",
      "rpc",
      "rpc.activities.write",
      "rpc.voice.read",
      "rpc.voice.write",
      "rpc.notifications.read"
    ]
  },
  {
    id: "developer",
    label: "Developer",
    scopes: [
      "role_connections.write",
      "applications.builds.upload",
      "applications.builds.read",
      "applications.store.update",
      "applications.entitlements",
      "applications.commands",
      "applications.commands.update",
      "applications.commands.permissions.update"
    ]
  }
];

export const OAUTH_SCOPES = SCOPE_GROUPS.flatMap((group) => group.scopes);

// Scopes that commonly-used apps need. Disabling them may break things.
export const DO_NOT_DISABLE = [
  "bot",
  "applications.commands",
  "guilds",
  "identify",
  "applications.entitlements",
  "role_connections.write"
];

// Scopes the extension recommends blocking for privacy.
export const PLEASE_DISABLE = ["guilds.join", "gdm.join", "dm_channels.read"];
