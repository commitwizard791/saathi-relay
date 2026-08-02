# Deploy SaathiRelay to GitHub Pages

Your GitHub username: **commitwizard791**  
After deploy, your live link will be:

**https://commitwizard791.github.io/saathi-relay/**

---

## You are on the WRONG page

The screen **"Pages / Add a verified domain"** is only for custom domains like `saathirelay.com`.

You do **not** need that to share the app. Skip it.

---

## Step 1 — Create a repository

1. Open https://github.com/new
2. Repository name: `saathi-relay`
3. Visibility: **Public**
4. Do **not** add README (you already have files)
5. Click **Create repository**

---

## Step 2 — Upload project files

On the empty repo page:

1. Click **Add file** → **Upload files**
2. Drag these from `C:\Users\Arpita Patil\Projects\saathi-relay`:

```
index.html
manifest.json
sw.js
.nojekyll
css/styles.css
js/app.js
js/db.js
js/relay.js
icons/icon-192.svg
icons/icon-512.svg
README.md
```

3. Click **Commit changes**

---

## Step 3 — Enable GitHub Pages (correct place)

1. Open your repo: `https://github.com/commitwizard791/saathi-relay`
2. Click **Settings** (repo settings, not your profile settings)
3. Left sidebar → **Pages**
4. Under **Build and deployment**:
   - Source: **Deploy from a branch**
   - Branch: **main** → folder **/ (root)**
5. Click **Save**

Wait 1–2 minutes. Refresh the Pages section — you'll see:

> Your site is live at **https://commitwizard791.github.io/saathi-relay/**

Share that link with anyone.

---

## Step 4 — Install as app (optional)

On phone or desktop, open the link → browser menu → **Install app** / **Add to Home screen**.

Works offline after the first visit.

---

## Easier alternative (no GitHub)

1. Go to https://app.netlify.com/drop
2. Drag the entire `saathi-relay` folder
3. Copy the URL Netlify gives you (e.g. `https://random-name.netlify.app`)

No account required for a quick demo.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| 404 on GitHub Pages | Wait 2 min; check branch is `main` and folder is `/ (root)` |
| CSS/JS not loading | Ensure `.nojekyll` file was uploaded |
| "Domain is not valid" | You're on verified domains — ignore that page |
| Page looks broken | Open the `/saathi-relay/` URL with trailing slash |
