# VEYRA enquiry security change

This branch protects `POST /api/enquiries` with an in-memory, IP-keyed rate limiter (5 attempts per 15 minutes) and server-side input validation. All accepted dates are parsed as calendar dates and compared against today's date in `Asia/Kolkata`.

## Deployment configuration

`TRUST_PROXY_HOPS` controls the number of reverse proxy hops Express trusts. It defaults to `1` when Render sets `RENDER`, or `0` locally. Review the real deployment topology before changing the value. Never blindly configure `trust proxy: true`.

On Render, test from **two separate networks** after staging: inspect the `RateLimit` response headers for one request per network, confirm neither network's usage affects the other, and verify that a crafted incoming `X-Forwarded-For` request cannot change the apparent visitor identity. If either fails, fix the trust configuration before enabling traffic. Do not log real customer IPs or enquiry bodies in production merely to debug rate limiting.

The limiter uses in-memory storage: deploy a shared store (e.g. Redis) before running multiple backend instances, and consider additional spam mitigation if abuse persists.

## Running the backend checks

From `server/`:

```bash
npm install
npm test
```

The enquiry tests stub database creation, so they do not require a MongoDB connection. The Node tests do **not** prove production proxy configuration or database persistence.

## Notes

- Only `server/` source, tests, and this CI workflow were changed.
- `main` was not modified; merge only after reviewing the PR and checking CI and the Render proxy behavior.
- The destination allowlist must be updated when new bookable destinations are introduced.
