# TestPostgree

## Deploy on Render

The included `render.yaml` configures the Node web service without provisioning a new database. To redeploy an existing Render service, keep its existing database and set `DATABASE_URL` to that database's connection string in the service environment. The build command builds the Vite frontend, the pre-deploy command syncs the Drizzle schema when database configuration is present, and the start command runs the Express server with WebSocket support.

The app listens on Render's assigned `PORT`. Keep the existing `SESSION_SECRET` value (at least 16 characters) so active sessions remain valid across redeploys. Keep the web service at one instance because the app's live state and schedulers are process-local. If applying this file through a Blueprint, link it to the existing web service rather than creating a duplicate, and provide the existing `DATABASE_URL` and `SESSION_SECRET` values when prompted.

For a dashboard-managed Render service, use `npm ci --include=dev --legacy-peer-deps && npm run build` as the build command, `npm run db:push` as the pre-deploy command, and `npm start` as the start command. Set `NODE_ENV=production` and keep the existing `DATABASE_URL` and `SESSION_SECRET` environment variables.

For encrypted manual KYC document review, set a stable `KYC_DOCUMENT_SECRET` of at least 32 characters in the service environment. Back it up securely and keep the same value across deploys; changing or losing it makes previously submitted documents unreadable. Without this secret (or a `SESSION_SECRET` of at least 32 characters), KYC uploads are unavailable.

Set `APP_URL` to the public Render URL in the service's environment settings. Add `GEMINI_API_KEY` if Gemini-powered features are needed. For automated email, configure either `RESEND_API_KEY` or the `SMTP_*` settings (including `EMAIL_FROM`). Optional `ETHERSCAN_API_KEY` and `BSCSCAN_API_KEY` improve on-chain verification. Review schema changes carefully before deploying to a database with existing data.

For local PostgreSQL, set `DATABASE_URL` before running `npm run db:push`, then use `npm run dev`.
