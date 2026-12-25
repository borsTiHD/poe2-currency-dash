# Login (OIDC)

Optional. With an OpenID Connect provider such as [Pocket ID](https://pocket-id.org), Authentik or Keycloak, administrators get an [admin area](#admin-area), and the [server info page](configuration.md#core-settings) can be limited to them. Everything else stays public, and without the `POE2_OIDC_*` variables nothing changes.

The group at the provider decides the role:

| Who | Sees |
|---|---|
| Visitor (not signed in) | All public pages. |
| User: member of `POE2_OIDC_USER_GROUP` | The same as a visitor for now, plus the name in the settings menu. |
| Admin: member of `POE2_OIDC_ADMIN_GROUP` | Also the admin area and a limited server info. |

Without a user group only admins can sign in. Members of both groups are admins. The app stores no users.

## Settings

| Variable | Default | Purpose |
|---|---|---|
| `POE2_OIDC_ISSUER` | empty | Issuer URL of the provider (for Pocket ID its `APP_URL`). |
| `POE2_OIDC_CLIENT_ID` | empty | Client ID. |
| `POE2_OIDC_CLIENT_SECRET` | empty | Client secret (the app is a confidential client). |
| `POE2_OIDC_REDIRECT_URL` | empty | Public callback URL of the dashboard, always ending with `/api/auth/callback`. |
| `POE2_OIDC_ADMIN_GROUP` | empty | Exact name of the group whose members are admins. |
| `POE2_OIDC_SESSION_SECRET` | empty | At least 32 random characters; encrypts the session cookie. |
| `POE2_OIDC_USER_GROUP` | empty | Optional: exact name of the group whose members may sign in without admin rights. |
| `POE2_OIDC_SCOPES` | `openid profile groups` | Requested scopes. |
| `POE2_OIDC_GROUPS_CLAIM` | `groups` | Claim with the group names. |
| `POE2_OIDC_SESSION_HOURS` | `8` | Hours until everyone has to sign in again (0.25–720), not extended by activity. |
| `POE2_SERVER_INFO_ACCESS` | `public` | `admin` limits `/server-info` and its API to admins. |

The first six are all required. If one is missing or invalid, the login stays off and a warning at start names the variable. The issuer and the callback URL must use `https`; `http` is only accepted for `localhost`. Values that consist only of digits are rejected.

Create a session secret:

```bash
openssl rand -hex 32
```

## Pocket ID

1. Create a user group, e.g. `poe2_admins`, and add yourself. `POE2_OIDC_ADMIN_GROUP` needs its **Name**, not the friendly name.
2. Create an OIDC client. Keep it confidential (not public) and turn on PKCE.
3. Add the callback URL, e.g. `https://poe2.example.com/api/auth/callback`. It must match `POE2_OIDC_REDIRECT_URL` exactly, including the missing slash at the end.
4. On the **Access** tab, allow the group (and the group for users, if you use one). A new client lets nobody in.
5. Configure the dashboard and restart it:

```yaml
POE2_OIDC_ISSUER: https://id.example.com
POE2_OIDC_CLIENT_ID: <client id>
POE2_OIDC_CLIENT_SECRET: <client secret>
POE2_OIDC_REDIRECT_URL: https://poe2.example.com/api/auth/callback
POE2_OIDC_ADMIN_GROUP: poe2_admins
POE2_OIDC_SESSION_SECRET: <openssl rand -hex 32>
POE2_SERVER_INFO_ACCESS: admin
```

Sign in from the settings menu in the header or by opening `/server-info`. Do not deselect the groups on the consent screen, the app cannot recognize admins without them.

## Admin area

Signed-in admins find the admin area (`/admin`) in the settings menu of the header:

- **Tracked items:** add, change, turn off and delete the items of `tracked-items.json`, see [GGG Trade](trade.md#editing-in-the-admin-area).
- **End all sessions:** signs out everyone on every device, including copied cookies. Everyone has to sign in again and the group is checked anew.

Every admin may change these settings. Without a working login the page does not exist (404).

## Other providers

The app needs OIDC discovery (`/.well-known/openid-configuration`) and a claim with the group names, in the ID token or the user info. If the provider rejects the scope `groups`, remove it from `POE2_OIDC_SCOPES` and add the groups to another scope there. If the groups are in another claim, set `POE2_OIDC_GROUPS_CLAIM` (top-level claims only).

People in neither group never get a session, but who turns them away depends on the provider. Pocket ID refuses them itself when none of their groups may use the client. If the provider lets them through, the dashboard checks the group and shows "No admin rights", or "No access" with a user group.

## Good to know

- **Broken configuration locks:** with `POE2_SERVER_INFO_ACCESS=admin` and no working login, nobody can open the server info. An unknown value also counts as `admin`.
- **`POE2_SERVER_INFO_ENABLED=false` still wins** and hides the page from admins too.
- **Changed groups** count from the next login: removed admins keep access until their session ends. **End all sessions** in the admin area locks them out at once; a new `POE2_OIDC_SESSION_SECRET` does the same after a restart.
- **Signing out** ends the session of this browser, not the one at the provider. A copied cookie stays valid until it expires or all sessions are ended.
- **The database is needed:** while it cannot be read, nobody counts as signed in.
- **`/metrics`** has its own protection (`POE2_METRICS_TOKEN`), the login does not cover it.
- **Reverse proxy:** open the dashboard under the address of the callback URL. A login started under another address (e.g. the LAN IP) cannot be finished. Set [`POE2_TRUST_PROXY`](deployment.md#public-deployments), otherwise all visitors share one limit for login attempts.

## Troubleshooting

The login page names the reason of a failed login, the server log the technical cause (error codes only, no tokens or personal data).

| Message | Check |
|---|---|
| No login entry in the settings menu | The configuration is incomplete, see the warning at start. |
| Login service not reachable | Issuer URL, DNS and certificate **from inside the container**. |
| The login took too long | More than 10 minutes, another browser, or the dashboard was opened under a different address than the callback URL. |
| Login failed | Client ID and secret, server clock, database. |
| Login refused or cancelled | You cancelled, or the provider does not allow this user. |
| No groups received | Scopes, name of the claim, consent of the user. |
| No admin rights | `POE2_OIDC_ADMIN_GROUP` is the exact group name (case-sensitive) and the user is a member. Signed-in users also see this when they open a page for admins. |
| No access | The user is in neither `POE2_OIDC_ADMIN_GROUP` nor `POE2_OIDC_USER_GROUP`. |
| Error page of the provider | The callback URL is not registered, or the user is not allowed to use the client. |
