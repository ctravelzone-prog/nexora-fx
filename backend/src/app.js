// app.js — Express app entry point: wires up the whole backend.
// Sets up CORS, JSON parsing and static files, applies rate limits, then
// mounts every user route (/api/auth, /api/user, /api/deposit, /api/withdraw,
// /api/copy, /api/kyc, /api/support, /api/request-money, /api/2fa,
// /api/referral, /api/market) and every admin route (/api/admin/*).
// Also serves the frontend SPA and the admin page, and starts the daily
// auto-profit scheduler on boot.
// Gotchas: the public API is capped at 1000 requests / 15 min per IP, but
// /api/admin/* is skipped from that cap and has its own 3000 req / 15 min
// cap, because the admin dashboard polls every second (~900 req / 15 min)
// and would otherwise hit 429 after ~3 minutes.
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const rateLimit = require('express-rate-limit');
const { getDb } = require('./models/database');
const { ADMIN_LOGIN_PATH } = require('./config/admin');
const { getUploadsDir, ensureUploadsDir } = require('./services/uploads');

const app = express();
app.set('trust proxy', 1); // behind Render proxy — rate limit uses real client IP

// Middleware
app.use(cors({ origin: '*', credentials: true }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
ensureUploadsDir();
app.use('/uploads', express.static(getUploadsDir()));
app.use('/assets', express.static(path.join(__dirname, '../../frontend/assets')));

// Rate limiting — the public API is capped at 1000 requests / 15 min per IP.
// The admin panel is excluded from that cap: it polls the dashboard every second
// (1s auto-refresh), which alone is ~900 requests / 15 min and tripped the old
// 200 cap with a 429 after ~3 minutes. Admin access already requires a valid
// admin JWT, so the admin API gets its own higher cap instead.
// Skipped from the general cap (cheap reads that poll on a timer):
//  /api/market/quotes (landing polls every 5s = 180 calls / 15 min)
//  /api/app/version (app checks it on open)
//  GET /api/user/notifications (bell polls every 15s = 60 calls / 15 min)
//  GET /api/support/tickets* (support thread polls every 3s = 300 calls /
//  15 min — that alone ate the whole old 200 budget, so login answered 429).
// The last two need a valid user JWT, so skipping them is safe; the cap
// stays for real actions. The 1000 cap (was 200) also gives headroom when
// several users share one mobile-network IP.
// Login/register get their own strict cap (30 / 15 min per IP) so password
// guessing stays blocked even with the higher general cap.
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 1000, skip: (req) => {
  const u = req.originalUrl;
  if (u.startsWith('/api/admin/')) return true;
  if (u.startsWith('/api/market/quotes')) return true;
  if (u.startsWith('/api/app/version')) return true;
  if (req.method === 'GET' && u.startsWith('/api/user/notifications')) return true;
  if (req.method === 'GET' && u.startsWith('/api/support/tickets')) return true;
  if (req.method === 'GET' && u.startsWith('/api/auth/forget-request/')) return true;
  return false;
} });
app.use('/api/', limiter);
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, handler: (req, res) => res.status(429).json({ error: 'Too many login attempts. Please try again in a few minutes.' }), standardHeaders: false, legacyHeaders: false });
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
const adminLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 3000 });
app.use('/api/admin/', adminLimiter);

// Initialise DB
getDb();

// Daily auto profit (Mon-Fri, 12:00 PM Dhaka, Sat/Sun skipped; manual Apply stays)
try { require('./services/autoProfit').startAutoProfit(); }
catch (e) { console.error('[auto-profit] Scheduler failed to start:', e.message); }

// API Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/auth', require('./routes/auth2'));
app.use('/api/user', require('./routes/user'));
app.use('/api/deposit', require('./routes/deposit'));
app.use('/api/withdraw', require('./routes/withdraw'));
app.use('/api/copy', require('./routes/copy'));
app.use('/api/kyc', require('./routes/kyc'));
app.use('/api/support', require('./routes/support'));
app.use('/api/request-money', require('./routes/requestMoney'));
app.use('/api/2fa', require('./routes/twofa'));
app.use('/api/referral', require('./routes/referral'));
app.use('/api/market', require('./routes/market'));
app.use('/api/app', require('./routes/app'));
app.use('/api/track', require('./routes/track'));

// Admin routes (all under /api/admin/*)
app.use('/api/admin/auth', require('./routes/admin/auth'));
app.use('/api/admin', require('./routes/admin/dashboard'));
app.use('/api/admin/finance', require('./routes/admin/finance'));
app.use('/api/admin/users', require('./routes/admin/users'));
app.use('/api/admin/traders', require('./routes/admin/traders'));
app.use('/api/admin/profit', require('./routes/admin/profit'));
app.use('/api/admin/settings', require('./routes/admin/settings'));
app.use('/api/admin/campaigns', require('./routes/admin/campaigns'));
app.use('/api/admin/user-bans', require('./routes/admin/userBans'));
app.use('/api/admin/trader-cut', require('./routes/admin/traderCut'));
app.use('/api/campaigns', require('./routes/campaigns'));
app.use('/api/trader-cut', require('./routes/traderCut'));
app.use('/api/admin/kyc', require('./routes/admin/kyc'));
app.use('/api/admin/tickets', require('./routes/admin/tickets'));
app.use('/api/admin/forget-requests', require('./routes/admin/forget'));
app.use('/api/admin/profile-requests', require('./routes/admin/profileRequests'));
app.use('/api/admin/money-requests', require('./routes/admin/moneyRequests'));
app.use('/api/admin/user-blocks', require('./routes/admin/userBlocks'));
app.use('/api/admin', require('./routes/admin/misc'));

// Public settings API (no auth)
// GET /api/settings — public, no auth. Returns every site_settings row
// as one JSON object; the frontend reads branding, money rules and flags from it.
app.get('/api/settings', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT key,value FROM site_settings').all();
  const s = {};
  // Encrypted secrets (keys ending in _enc) are NEVER exposed publicly.
  for (const r of rows) { if (!r.key.endsWith('_enc')) s[r.key] = r.value; }
  res.json(s);
});

// Serve frontend
const frontendPath = path.join(__dirname, '../../frontend');
// HTML is never cached: browsers (Safari especially) kept serving a stale
// index.html with old ?v= script tags after a deploy, so users saw the
// previous version until the tab was closed. JS/CSS stay cacheable —
// their ?v= version already busts them.
app.use(express.static(frontendPath, { setHeaders(res, filePath) { if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); } }));

// Admin login page route
// Serves the admin SPA page for the admin login route (see config/admin.js).
app.get(ADMIN_LOGIN_PATH, (req, res) => {
  res.sendFile(path.join(frontendPath, 'admin.html'));
});
// Any other /admin/* path also serves the admin SPA (client-side routing).
app.get('/admin/*', (req, res) => {
  res.sendFile(path.join(frontendPath, 'admin.html'));
});

// SPA fallback
// SPA fallback: any unmatched GET serves the user frontend (index.html).
app.get('*', (req, res) => {
  res.sendFile(path.join(frontendPath, 'index.html'));
});

// Start
const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
  console.log(`\nNexora Fx running at http://localhost:${PORT}`);
  console.log(`Admin login: http://localhost:${PORT}${ADMIN_LOGIN_PATH}`);
  console.log(`Press Ctrl+C to stop\n`);
});

// v1.5: instant phone notifications — WebSocket live push on /ws/live.
require('./services/livePush').attachLivePush(server);

module.exports = app;
