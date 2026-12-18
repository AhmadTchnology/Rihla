# Rihla - Netlify Deployment Guide

## Deployment Modes

| Mode | Backend Required | VITE_API_URL | Use Case |
|------|-----------------|--------------|----------|
| **Mock Data (Default)** | ❌ No | *unset/empty* | Demos, prototypes, static hosting |
| **External API** | ✅ Yes (Railway/Render/Fly.io) | `https://api.yourdomain.com/api` | Production with real backend |
| **Netlify Functions** | ⚠️ Limited | `/.netlify/functions/api` | Full-stack on Netlify (10s timeout) |

---

## Quick Deploy: Mock Data Mode (No Backend Needed)

**This is the default!** Just deploy to Netlify without setting `VITE_API_URL`.

### Option 1: Netlify Dashboard (Recommended)
1. Push this repo to GitHub
2. Go to [Netlify](https://app.netlify.com/) > Add new site > Import from Git
3. Select your repository
4. Build settings auto-detected from `netlify.toml`:
   - **Base directory**: `client`
   - **Build command**: `npm run build`
   - **Publish directory**: `client/dist`
5. **Do NOT set `VITE_API_URL`** (leave it unset)
6. Deploy!

### Option 2: Netlify CLI
```bash
# Install Netlify CLI
npm install -g netlify-cli

# Login
netlify login

# Build client
npm run build:netlify

# Deploy to production
netlify deploy --prod --dir=client/dist
```

### What works in Mock Data Mode:
- ✅ Flight search (with realistic pricing, airlines, routes)
- ✅ Hotel search (with filters, sorting, details)
- ✅ Home page (destinations, featured hotels)
- ✅ Services pages (groups, visa, insurance, eSIM)
- ✅ Multi-language (Arabic/English), currency (USD/IQD)
- ✅ Responsive UI, dark mode ready

### What shows "Not available in demo mode":
- 🔒 User authentication (login/register)
- 🔒 Booking creation & payment
- 🔒 Agency/admin dashboards
- 🔒 Wallet, team management

---

## Full-Stack Deployment Options

### Option A: Client on Netlify + API on Railway/Render/Fly.io (Recommended for Production)

1. **Deploy API** to Railway, Render, or Fly.io:
   - These platforms support long-running Node.js servers
   - Set environment variables: `JWT_SECRET`, `DATABASE_URL`, `PORT`
   - Run `npm run db:migrate` after deployment

2. **Deploy Client** to Netlify:
   - Set `VITE_API_URL` to your deployed API URL (e.g., `https://api.yourdomain.com/api`)

### Option B: Full-Stack on Netlify (Netlify Functions)

**Note**: Netlify Functions have limitations:
- 10s execution timeout (26s on Pro)
- 1024MB memory limit
- Cold starts
- Not ideal for WebSocket or long-running connections

To enable:
1. Uncomment `[functions]` section in `netlify.toml`
2. Install dependencies: `npm install -w server`
3. The API will be available at `/.netlify/functions/api/*`
4. Set `VITE_API_URL=/.netlify/functions/api` in Netlify env vars

## Environment Variables

### Required for API
| Variable | Description |
|----------|-------------|
| `JWT_SECRET` | Min 32-char random string for token signing |
| `DATABASE_URL` | PostgreSQL connection string (or leave empty for in-memory demo) |
| `NODE_ENV` | Set to `production` |

### Required for Client
| Variable | Description |
|----------|-------------|
| `VITE_API_URL` | Full API URL including `/api` path |

## Database Setup

For production, use a managed PostgreSQL:
- **Neon** (free tier): https://neon.tech
- **Supabase** (free tier): https://supabase.com
- **Railway**: https://railway.app
- **Render**: https://render.com

Run migrations after database is ready:
```bash
npm run db:migrate
```

## Custom Domain

1. In Netlify: Domain settings > Add custom domain
2. Configure DNS records as instructed
3. Enable HTTPS (automatic with Let's Encrypt)

## Troubleshooting

### Build Fails
- Check Node version (Netlify uses 18+ by default)
- Ensure all dependencies in `package.json`
- Check build logs for TypeScript errors

### API Returns 404 on Refresh
- SPA redirect is configured in `netlify.toml`
- Ensure `[[redirects]]` section exists

### CORS Errors
- API must allow requests from your Netlify domain
- Configure CORS in Express: `app.use(cors({ origin: 'https://your-site.netlify.app' }))`

### Function Timeout
- Netlify Functions max 10s (26s Pro)
- Optimize database queries
- Consider background jobs for heavy operations

## Useful Commands

```bash
# Local development
npm run dev

# Type checking
npm run typecheck

# Build for production
npm run build

# Database migration
npm run db:migrate

# Preview production build locally
npm run build:netlify && npx serve client/dist
```