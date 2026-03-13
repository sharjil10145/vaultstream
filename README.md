# 🔐 VaultStream

A secure, self-hosted platform for sharing locked videos and PDFs with unique unlock codes.

---

## Features

- **Two content libraries** — Videos and PDFs with built-in high-quality viewers
- **Built-in video player** — Byte-range streaming with resume playback
- **Built-in PDF viewer** — PDF.js powered, multi-page, zoom in/out, resume page
- **User accounts** — Anyone can sign up; first account becomes admin
- **Content locked by default** — Users see titles but cannot view until unlocked
- **Admin unlock codes** — Generate `XXXX-XXXX-XXXX` codes; only admin can see them
- **Code expiry** — Optional time-limited codes (set expiry in days)
- **Batch generation** — Create up to 100 codes at once
- **Code revocation** — Admin can revoke any unused or used code
- **Resume progress** — Video position and PDF page saved automatically
- **Analytics dashboard** — Total users, unlocks, top content, redemption rate
- **User management** — View, promote, or delete users
- **Rate limiting** — Brute-force protection on auth and code redemption
- **Responsive UI** — Works on desktop, tablet, and mobile

---

## Quick Start

### 1. Install

```bash
git clone <your-repo>
cd vaultstream
npm install
```

### 2. Configure

```bash
cp .env.example .env
```

Edit `.env` and set a strong `JWT_SECRET`:

```bash
# Generate a secure secret:
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

### 3. Run

```bash
npm start
# → http://localhost:3000
```

### 4. Create your admin account

Open `http://localhost:3000` and sign up. **The first account created is automatically the admin.**

Share the URL with your users — they sign up normally and get regular user accounts.

---

## Admin Workflow

1. **Upload content** → Admin panel → Upload → drop a video or PDF, add a title
2. **Generate codes** → Manage Codes → select content → set count & expiry → Generate
3. **Share codes** → Copy codes from the panel and send to users privately
4. **Monitor** → Analytics shows usage; Manage Codes shows who redeemed what

## User Workflow

1. Sign up at your shared URL
2. Browse the locked library
3. Go to **Unlock Code** tab, enter the code you received
4. Content is now unlocked — click to watch or read

---

## Deployment

### Option A — Railway (recommended, free tier)

1. Push code to GitHub
2. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub
3. Set env var `JWT_SECRET` in Railway dashboard
4. Done — Railway gives you a public URL

### Option B — Render (free tier)

1. Push to GitHub
2. [render.com](https://render.com) → New Web Service → connect repo
3. Build command: `npm install`
4. Start command: `npm start`
5. Add env var `JWT_SECRET`

### Option C — Fly.io

```bash
npm install -g flyctl
fly auth login
fly launch
fly secrets set JWT_SECRET=your-secret-here
fly deploy
```

### Option D — VPS (Ubuntu)

```bash
# Install Node 20
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install nodejs nginx

# Clone and setup
git clone <repo> /var/www/vaultstream
cd /var/www/vaultstream
npm install
cp .env.example .env && nano .env

# PM2 for process management
npm install -g pm2
pm2 start server/index.js --name vaultstream
pm2 save && pm2 startup

# Nginx reverse proxy
sudo nano /etc/nginx/sites-available/vaultstream
```

Nginx config:
```nginx
server {
    listen 80;
    server_name yourdomain.com;
    client_max_body_size 2G;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/vaultstream /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx

# SSL with Certbot
sudo certbot --nginx -d yourdomain.com
```

---

## Production Notes

### File Storage
By default, uploads are stored in `uploads/` on disk. For production with multiple instances or ephemeral filesystems (Render, Railway free tier), integrate **AWS S3** or **Cloudflare R2**:

```bash
npm install multer-s3 @aws-sdk/client-s3
```

Then replace the multer `diskStorage` in `server/routes/content.js` with `multerS3`.

### Database
The app uses a JSON file database (`data/db.json`) via **lowdb**. This is great for small to medium usage. For larger scale, migrate to **PostgreSQL** (with the same API shape using `pg` or `drizzle-orm`).

### Environment Variables

| Variable | Description | Default |
|---|---|---|
| `PORT` | Port to listen on | `3000` |
| `JWT_SECRET` | Secret for signing JWTs | *(required in prod)* |

---

## Project Structure

```
vaultstream/
├── server/
│   ├── index.js          # Express app entry point
│   ├── db.js             # Database (lowdb JSON)
│   ├── middleware.js      # JWT auth middleware
│   └── routes/
│       ├── auth.js        # /api/auth — login, signup, /me
│       ├── content.js     # /api/content — upload, list, stream
│       ├── codes.js       # /api/codes — generate, redeem, revoke
│       └── admin.js       # /api/admin — users, analytics
├── public/
│   ├── index.html         # Single-page app shell
│   ├── css/app.css        # Styles
│   └── js/app.js          # Frontend logic
├── uploads/
│   ├── videos/            # Uploaded video files
│   └── pdfs/              # Uploaded PDF files
├── data/
│   └── db.json            # Database (auto-created)
├── .env.example
├── .gitignore
└── package.json
```

---

## API Reference

### Auth
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/signup` | — | Create account |
| POST | `/api/auth/login` | — | Login |
| GET | `/api/auth/me` | User | Get current user |

### Content
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/content` | User | List all content with lock status |
| POST | `/api/content/upload` | Admin | Upload video or PDF |
| GET | `/api/content/:id` | User | Get content info |
| GET | `/api/content/:id/stream` | User* | Stream file (locked check) |
| POST | `/api/content/:id/progress` | User | Save progress |
| GET | `/api/content/:id/progress` | User | Get progress |
| DELETE | `/api/content/:id` | Admin | Delete content |

*Stream also accepts `?token=` query param for browser media elements.

### Codes
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/codes/generate` | Admin | Generate unlock codes |
| POST | `/api/codes/redeem` | User | Redeem a code |
| GET | `/api/codes` | Admin | List all codes |
| DELETE | `/api/codes/:id` | Admin | Revoke a code |

### Admin
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/admin/users` | Admin | List all users |
| DELETE | `/api/admin/users/:id` | Admin | Delete user |
| POST | `/api/admin/users/:id/promote` | Admin | Promote to admin |
| GET | `/api/admin/analytics` | Admin | Platform analytics |
| GET | `/api/admin/access` | Admin | All access records |
