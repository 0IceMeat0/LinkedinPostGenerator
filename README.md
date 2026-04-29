# LinkedIn Post Bot 🤖

Telegram bot that generates LinkedIn posts in your personal style using Claude (Anthropic API).

Built for Danil Mamulian — style trained on his existing posts (honest, direct, strong hooks, short paragraphs, open questions at the end).

## Features

- `/post <topic>` — full LinkedIn post in your style
- `/variants <topic>` — 3 posts with different hook angles
- `/hooks <topic>` — 5 clickbait hook ideas
- `/rewrite` — rewrite your draft into your style
- Password-gated access
- Just send any text → gets turned into a post

---

## 🚀 Quick Start (Local)

### 1. Get your keys

**Telegram Bot Token:**
1. Open [@BotFather](https://t.me/BotFather) in Telegram
2. Send `/newbot`
3. Choose a name and username (must end in `bot`)
4. Copy the token

**Anthropic API Key:**
1. Go to [console.anthropic.com](https://console.anthropic.com)
2. Sign up / log in
3. Top up balance ($5 is plenty for months of use)
4. Create an API key in Settings → API Keys
5. Copy it

### 2. Install and run

```bash
npm install
cp .env.example .env
# Edit .env and paste your tokens + choose a password
npm run dev
```

Open your bot in Telegram, send `/start`, enter the password — done.

---

## ☁️ Deploy to Railway

### Option A — via GitHub (recommended)

1. Push this project to a GitHub repo
2. Go to [railway.app](https://railway.app) and sign in with GitHub
3. Click **New Project → Deploy from GitHub repo**
4. Select this repo
5. Railway auto-detects Node.js and builds it
6. Go to **Variables** tab and add:
   - `TELEGRAM_BOT_TOKEN` — your bot token
   - `ANTHROPIC_API_KEY` — your Anthropic key
   - `ACCESS_PASSWORD` — your chosen password
   - `CLAUDE_MODEL` — `claude-opus-4-7` (optional, defaults to this)
7. Railway redeploys automatically. Done.

### Option B — via Railway CLI

```bash
npm i -g @railway/cli
railway login
railway init
railway up
railway variables set TELEGRAM_BOT_TOKEN=xxx ANTHROPIC_API_KEY=xxx ACCESS_PASSWORD=xxx
```

### ⚠️ Railway free tier notes
- $5 of free credits per month
- This bot sleeps on low traffic — Telegram will wake it on each message (first response may take 2–3s extra)
- For always-on, add a credit card (still only pay for actual usage; ~$1–3/month realistic)

---

## 💰 Cost estimate

Claude Opus 4.7:
- Input: ~$15 per 1M tokens
- Output: ~$75 per 1M tokens

One post ≈ 500 input + 400 output tokens ≈ **$0.04 per post**.

Generating 30 posts/month = ~**$1.20/month**.

If you want cheaper, change `CLAUDE_MODEL` to `claude-sonnet-4-6` or `claude-haiku-4-5-20251001` in env vars.

---

## 📁 Project structure

```
linkedin-bot/
├── src/
│   ├── index.ts          # Telegram bot logic & command handlers
│   ├── claude.ts         # Anthropic API calls (generate, variants, hooks, rewrite)
│   ├── style-prompt.ts   # System prompt with Danil's style rules
│   └── auth.ts           # Password gate & user whitelist (file-based)
├── package.json
├── tsconfig.json
├── railway.json          # Railway deploy config
├── .env.example
└── README.md
```

---

## 🛠 Customizing your style

The magic is in `src/style-prompt.ts`. As you publish more posts, you can:

1. Edit the rules (hooks, tone, topics, etc.)
2. Add example posts inline for few-shot learning:

```ts
## EXAMPLE POSTS
<example>
[paste one of your best posts here]
</example>
```

Push the change → Railway redeploys → bot uses the updated style instantly.

---

## 🐛 Troubleshooting

**Bot doesn't respond:**
- Check Railway logs for errors
- Verify all 3 env vars are set
- Make sure the bot token is correct (test by visiting `https://api.telegram.org/bot<TOKEN>/getMe`)

**"Wrong password" even with correct password:**
- Check for trailing spaces in the `ACCESS_PASSWORD` env var on Railway

**Claude API errors:**
- Verify your Anthropic account has balance
- Check the model name matches a current model

---

## 📜 License

Private / personal use.
