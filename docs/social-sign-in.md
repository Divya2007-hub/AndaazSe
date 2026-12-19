# Social sign-in

Local password sign-in and registration remain available. Each social provider is optional. A provider appears only when its backend client ID and secret are set. No credentials are required from visitors.

For local development open the website at http://127.0.0.1:5173 or http://localhost:5173. Register both callback URLs as described in the [deployment guide](production.md). Google sign-in also checks the signed ID token, issuer, client audience, expiry and nonce. For production use the configured HTTPS APP_ORIGIN. Register a confidential web application with each provider you intend to use, using its exact callback URL. Replace the local origin below with APP_ORIGIN on your host. Some providers require an approved HTTPS domain or test accounts.

| Provider | Backend environment variables | Local callback |
| --- | --- | --- |
| [Google](https://developers.google.com/identity/protocols/oauth2/web-server) | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | http://127.0.0.1:5173/api/auth/social/google/callback |
| [GitHub](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) | GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET | http://127.0.0.1:5173/api/auth/social/github/callback |
| [Microsoft](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow) | MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET | http://127.0.0.1:5173/api/auth/social/microsoft/callback |

For Microsoft use a web app supporting the common endpoint. Google and Microsoft use openid and profile. GitHub uses read:user. Keep secrets in the backend environment and restart FastAPI after changing them. Forward /api to FastAPI with the prefix stripped, preserve query strings and redirects, and exclude OAuth codes from proxy logs.

The backend checks a browser-bound, single-use state and sends a PKCE verifier with the authorization code. It uses a provider subject ID to choose a separate private kitchen. There is no automatic merging by email. Sign back in with the original method to access earlier recipes.

To verify a live configuration, open the studio signed out, choose the provider, finish the provider consent flow, save a recipe, then sign out and sign back in with the same provider. Check a different account cannot read the first account's recipe. The automated tests use local simulated exchanges.
