# 🚀 RizChat Deployment Guide - Step by Step

## ✅ What You Already Have
- ✅ MongoDB Atlas: `mongodb+srv://rizzonixstudios:m6ONLNKrWtop6637@cluster0.rzauj6g.mongodb.net/`
- ✅ Code ready in: `d:\RizArtz-RizChat\CipherChat-Major-Project-main`

---

## 📋 PREPARATION (5 minutes)

### Step 1: Push Your Code to GitHub

If you haven't already pushed your rebranded code:

```powershell
# Navigate to your project
cd "d:\RizArtz-RizChat\CipherChat-Major-Project-main"

# Initialize git (if not already done)
git init

# Add all files
git add .

# Commit
git commit -m "RizChat rebranded - ready for deployment"

# Create new repository on GitHub.com first, then:
git remote add origin https://github.com/YOUR_USERNAME/rizchat.git
git branch -M main
git push -u origin main
```

**Don't have GitHub account?**
1. Go to https://github.com
2. Sign up (free)
3. Click "New repository" → Name it "rizchat" → Create
4. Follow the commands above

---

### Step 2: Prepare Your MongoDB Connection String

Your MongoDB URI needs the database name added:

**Current:**
```
mongodb+srv://rizzonixstudios:m6ONLNKrWtop6637@cluster0.rzauj6g.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
```

**Updated (with database name):**
```
mongodb+srv://rizzonixstudios:m6ONLNKrWtop6637@cluster0.rzauj6g.mongodb.net/rizchat?retryWrites=true&w=majority&appName=Cluster0
```

**What changed:** Added `/rizchat` before the `?`

---

### Step 3: Generate JWT Secret

Run this in PowerShell:

```powershell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 64 | ForEach-Object {[char]$_})
```

**Copy the output** (it will look like random letters/numbers). You'll need this for Render.

Example output: `aB3dE9fG2hI5jK8lM1nO4pQ7rS0tU6vW9xY2zA5bC8dE1fG4hI7jK0lM3n`

---

## 🟢 PART 1: DEPLOY BACKEND TO RENDER (15 minutes)

### Step 1: Create Render Account

1. Go to https://render.com
2. Click **"Get Started for Free"**
3. Click **"Sign in with GitHub"**
4. Authorize Render to access GitHub

---

### Step 2: Create New Web Service

1. In Render Dashboard, click **"New +"** (top right)
2. Select **"Web Service"**
3. Click **"Build and deploy from a Git repository"** → **Next**

---

### Step 3: Connect Your Repository

1. Find your `rizchat` repository in the list
2. Click **"Connect"**

**Don't see your repo?**
- Click "Configure account" → Select your GitHub account
- Give Render permission to access your repositories
- Refresh and try again

---

### Step 4: Configure Web Service Settings

Fill in these **exactly**:

#### **Basic Settings:**

| Field | Value |
|-------|-------|
| **Name** | `rizchat-server` |
| **Region** | Choose closest to you (e.g., `Oregon (US West)` or `Frankfurt (EU)`) |
| **Branch** | `main` |
| **Root Directory** | Leave **EMPTY** |
| **Runtime** | `Node` |
| **Build Command** | `npm install && npm run build` |
| **Start Command** | `npm --workspace server run start` |

#### **Instance Type:**
- Select **"Free"** (Free tier works great for testing)

---

### Step 5: Add Environment Variables

Scroll down to **"Environment Variables"** section.

Click **"Add Environment Variable"** for each:

| Key | Value | Notes |
|-----|-------|-------|
| `NODE_ENV` | `production` | Don't change |
| `PORT` | `10000` | Render uses port 10000 |
| `MONGODB_URI` | `mongodb+srv://rizzonixstudios:m6ONLNKrWtop6637@cluster0.rzauj6g.mongodb.net/rizchat?retryWrites=true&w=majority&appName=Cluster0` | Your MongoDB with `/rizchat` added |
| `JWT_SECRET` | (paste the random string you generated) | The 64-character random string |
| `CLIENT_ORIGIN` | `https://localhost:5173` | We'll update this after Vercel |

**⚠️ IMPORTANT:** Make sure MongoDB URI has `/rizchat` before the `?`

---

### Step 6: Deploy Backend

1. Click **"Create Web Service"** (bottom of page)
2. Wait 5-10 minutes while Render:
   - Clones your repository
   - Installs dependencies
   - Builds your backend
   - Starts the server

**You'll see logs scrolling.** Wait for:
```
✓ Build successful
✓ Deploy live
```

---

### Step 7: Get Your Backend URL

1. Once deployed, you'll see: **"Your service is live 🎉"**
2. At the top, copy your URL: `https://rizchat-server-xxxx.onrender.com`
3. **Save this URL somewhere!** You need it for Vercel.

---

### Step 8: Test Your Backend

1. Open a new browser tab
2. Go to: `https://rizchat-server-xxxx.onrender.com/api/health`
   (replace `xxxx` with your actual URL)

**Should return:**
```json
{
  "ok": true,
  "service": "rizchat-server"
}
```

✅ **If you see this, your backend is LIVE!**

❌ **If you get an error:**
- Click "Logs" tab in Render
- Look for red error messages
- Common issues:
  - MongoDB connection failed → Check URI has `/rizchat`
  - Build failed → Check your git push was successful

---

## 🔵 PART 2: DEPLOY FRONTEND TO VERCEL (10 minutes)

### Step 1: Prepare Code for Vercel

We need to create a configuration file.

#### Create `vercel.json` file:

In your project root (`d:\RizArtz-RizChat\CipherChat-Major-Project-main`), create a new file called `vercel.json`:

```json
{
  "buildCommand": "npm run build:shared && npm run build:calling-shared && npm run build:client",
  "outputDirectory": "client/dist",
  "installCommand": "npm install",
  "framework": null,
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}
```

#### Update API Configuration:

Open `client/src/lib/api.ts` and find this line near the top:

```typescript
const API_BASE_URL = "http://localhost:4000";
```

**Replace it with:**

```typescript
const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
```

---

### Step 2: Push Changes to GitHub

```powershell
cd "d:\RizArtz-RizChat\CipherChat-Major-Project-main"

git add .
git commit -m "Add Vercel configuration"
git push
```

---

### Step 3: Create Vercel Account

1. Go to https://vercel.com
2. Click **"Sign Up"**
3. Choose **"Continue with GitHub"**
4. Authorize Vercel

---

### Step 4: Import Project

1. In Vercel Dashboard, click **"Add New..."** → **"Project"**
2. Find your `rizchat` repository
3. Click **"Import"**

---

### Step 5: Configure Project

#### **Framework Preset:**
- Vercel should auto-detect **"Vite"** ✅

#### **Root Directory:**
- Leave **EMPTY** (or `.`)

#### **Build Settings - Override:**

| Setting | Value |
|---------|-------|
| **Build Command** | `npm run build:shared && npm run build:calling-shared && npm run build:client` |
| **Output Directory** | `client/dist` |
| **Install Command** | `npm install` |

---

### Step 6: Add Environment Variables

Click **"Environment Variables"** section.

Add this **one variable**:

| Name | Value |
|------|-------|
| `VITE_API_URL` | `https://rizchat-server-xxxx.onrender.com` |

**⚠️ IMPORTANT:** 
- Use YOUR actual Render URL (the one you saved earlier)
- Include `https://`
- **NO trailing slash** at the end

Example: `https://rizchat-server-ab12.onrender.com` ✅
NOT: `https://rizchat-server-ab12.onrender.com/` ❌

---

### Step 7: Deploy Frontend

1. Click **"Deploy"**
2. Wait 3-5 minutes
3. You'll see: **"Congratulations! 🎉"**

---

### Step 8: Get Your Frontend URL

1. Vercel will show your URL: `https://rizchat-xxxx.vercel.app`
2. Click **"Visit"** to open your app
3. **Copy this URL!** You need it for the next step.

---

## 🔗 PART 3: CONNECT FRONTEND & BACKEND (5 minutes)

### Step 1: Update Backend CLIENT_ORIGIN

1. Go back to **Render Dashboard** (render.com)
2. Click on your **rizchat-server** service
3. Click **"Environment"** in the left sidebar
4. Find the `CLIENT_ORIGIN` variable
5. Click **"Edit"**
6. Change the value to your Vercel URL: `https://rizchat-xxxx.vercel.app`

**⚠️ IMPORTANT:**
- Use YOUR actual Vercel URL
- Include `https://`
- **NO trailing slash**

Example:
```
https://rizchat-abc123.vercel.app ✅
https://rizchat-abc123.vercel.app/ ❌
```

7. Click **"Save Changes"**

---

### Step 2: Wait for Redeploy

Render will automatically redeploy your backend (takes 2-3 minutes).

Watch for: **"Deploy live"** ✅

---

## 🎉 PART 4: TEST YOUR LIVE APP (5 minutes)

### Step 1: Open Your App

1. Go to your Vercel URL: `https://rizchat-xxxx.vercel.app`
2. You should see the **RizChat login page**

---

### Step 2: Create First Account

1. Click **"Create account"**
2. Fill in:
   - Username: `alice`
   - Email: `alice@test.com`
   - Password: `password123`
3. Click **"Create account"**

**Should see:** "Welcome to RizChat" ✅

---

### Step 3: Test With Two Users

1. Open **Incognito/Private window**
2. Go to same URL: `https://rizchat-xxxx.vercel.app`
3. Create second account:
   - Username: `bob`
   - Email: `bob@test.com`
   - Password: `password123`

---

### Step 4: Send Messages

**In Alice's window:**
1. Search for "bob"
2. Click to open chat
3. Send a message: "Hello Bob!"

**In Bob's window:**
1. You should see the message appear instantly! ✅

---

## ✅ SUCCESS CHECKLIST

Your deployment is complete when:

- ✅ Backend health check works: `https://your-backend.onrender.com/api/health`
- ✅ Frontend loads: `https://your-app.vercel.app`
- ✅ Can create account
- ✅ Can log in
- ✅ Can search for users
- ✅ Can send messages
- ✅ Messages appear in real-time

---

## 🎯 YOUR LIVE URLS

Fill these in:

**Frontend (Vercel):** `https://______.vercel.app`

**Backend (Render):** `https://______.onrender.com`

**Database:** MongoDB Atlas (Cluster0)

---

## 🐛 TROUBLESHOOTING

### Problem: "Failed to fetch" errors

**Cause:** Frontend can't reach backend.

**Solution:**
1. Check `VITE_API_URL` in Vercel matches your Render URL
2. Check `CLIENT_ORIGIN` in Render matches your Vercel URL
3. Both must be **exact** (including https://, no trailing slash)
4. Redeploy both if you changed them

**How to redeploy:**
- **Vercel:** Click "Deployments" → Click the three dots → "Redeploy"
- **Render:** Click "Manual Deploy" → "Deploy latest commit"

---

### Problem: Backend shows "Application failed to respond"

**Cause:** Backend crashed or MongoDB connection failed.

**Solution:**
1. Go to Render Dashboard → Click your service
2. Click **"Logs"** tab
3. Look for errors in red
4. Common fixes:
   - **MongoDB connection error:** Check MONGODB_URI has `/rizchat` added
   - **JWT_SECRET too short:** Must be at least 32 characters
   - **Build failed:** Check GitHub push was successful

---

### Problem: Real-time messages don't work

**Cause:** WebSocket connection issues.

**Solution:**
1. Check browser console (F12) for errors
2. Make sure you're using `https://` not `http://`
3. If on Render Free tier, server may have spun down (wait 60 seconds)

---

### Problem: "CORS policy" error

**Cause:** CLIENT_ORIGIN mismatch.

**Solution:**
1. Render → Environment → CLIENT_ORIGIN must **exactly** match Vercel URL
2. Example: `https://rizchat-abc123.vercel.app`
3. No trailing slash!
4. After changing, wait for Render to redeploy

---

### Problem: Page loads but API calls fail

**Cause:** Wrong API URL in Vercel.

**Solution:**
1. Vercel Dashboard → Your project → Settings → Environment Variables
2. Check `VITE_API_URL` matches your Render backend URL
3. Must include `https://`
4. After changing: Vercel → Deployments → Redeploy

---

## 💰 COSTS

| Service | Plan | Cost | Notes |
|---------|------|------|-------|
| **Vercel** | Hobby | **FREE** | Unlimited bandwidth |
| **Render** | Free | **FREE** | Spins down after 15 min inactivity |
| **MongoDB Atlas** | M0 | **FREE** | 512MB storage |

**Total: $0/month** ✅

**Upgrade options:**
- **Render Starter ($7/mo):** No spin-down, always-on, faster
- **MongoDB M2 ($9/mo):** More storage, backups
- **Vercel Pro ($20/mo):** Custom domains, analytics

---

## 🎨 CUSTOM DOMAIN (Optional)

Want `rizchat.com` instead of `.vercel.app`?

### Step 1: Buy Domain
- Namecheap, GoDaddy, etc. (~$10-15/year)

### Step 2: Add to Vercel
1. Vercel → Your Project → Settings → Domains
2. Add your domain: `rizchat.com`
3. Follow DNS instructions

### Step 3: Update Render
1. Render → Environment → CLIENT_ORIGIN
2. Change to: `https://rizchat.com`
3. Save & redeploy

---

## 📱 SHARE YOUR APP

Your app is now **LIVE** and **PUBLIC**!

Share your Vercel URL with anyone:
```
https://rizchat-xxxx.vercel.app
```

They can:
- Create accounts
- Chat in real-time
- Use Ghost Messages
- Make voice/video calls

---

## 🔄 UPDATING YOUR APP

Made code changes? Deploy updates:

```powershell
# 1. Make your changes in code

# 2. Commit and push
git add .
git commit -m "Updated feature X"
git push

# 3. Automatic deployments!
# - Vercel: auto-deploys in 2-3 minutes
# - Render: auto-deploys in 5-10 minutes
```

Both platforms automatically redeploy when you push to GitHub! 🚀

---

## 🎉 CONGRATULATIONS!

Your RizChat app is now:
- ✅ Deployed on Vercel (Frontend)
- ✅ Deployed on Render (Backend)
- ✅ Connected to MongoDB Atlas (Database)
- ✅ Fully functional with real-time chat
- ✅ Accessible from anywhere in the world
- ✅ Running on 100% FREE infrastructure!

**Share it with the world! 🌍**
