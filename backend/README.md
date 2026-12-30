# lotteryquickpick-backend

Express server for Lottery Quick Picks. It generates the picks, emails them,
keeps the usage log, and serves the built React app from `build`.

Live site: https://cs.stcc.edu/specialapps/lotteryquickpicks/

## Testing

Run this in `backend` before deploying:

```
npm test
```

It checks every game, the API, email validation, login and the log page. New
games are covered automatically. The tests use a temporary login, and never send
email or touch the usage log. They don't cover the page itself, real reCAPTCHA
or email delivery, so still check those after deploying.

The `test` folder doesn't need to be uploaded.

## Deploying to cs.stcc.edu

The app runs from `~/lotteryquickpicks` under PM2, as `Lottery`.

1. If anything in `frontend` changed, build it on your PC:

   ```
   cd frontend
   npm run buildcopy
   ```

   This builds the site and copies it to `backend/build`. npm may report an
   error even though the copy worked: robocopy exit codes 1 to 7 are fine, and
   8 or higher is a real failure.

2. Upload what changed from `backend` to `~/lotteryquickpicks`. Files in `views`
   go in the server's `views` folder. If the frontend changed, replace the whole
   `build` folder.

   **Never upload `.env` or `node_modules`.** The server's `.env` has its own
   MongoDB settings.

3. Only if `package.json` or `package-lock.json` changed, upload both and
   reinstall on the server:

   ```
   cd ~/lotteryquickpicks
   rm -rf node_modules.bak
   cp -r node_modules node_modules.bak
   npm ci --omit=dev
   ```

4. Restart the app:

   ```
   pm2 restart Lottery --update-env
   ```

5. Open the site and press Ctrl+F5. Generate some picks, email them to yourself,
   then log in at `api/login` and check the log.

### If something goes wrong

- See why the app won't start: `pm2 logs Lottery --lines 50`
- Undo a bad `npm ci`:

  ```
  cd ~/lotteryquickpicks
  rm -rf node_modules
  mv node_modules.bak node_modules
  pm2 restart Lottery --update-env
  ```

- Undo a code change: check out the earlier commit on your PC, then deploy that.

## Apache

These lines belong in the HTTPS (port 443) site for cs.stcc.edu:

```apache
RedirectMatch ^/specialapps/lotteryquickpicks$ /specialapps/lotteryquickpicks/
ProxyPreserveHost On
ProxyPass /specialapps/lotteryquickpicks/ http://127.0.0.1:5000/
ProxyPassReverse /specialapps/lotteryquickpicks/ http://127.0.0.1:5000/

# Tell the app the visitor is on HTTPS, so its login cookie is marked Secure
<Location "/specialapps/lotteryquickpicks/">
    RequestHeader set X-Forwarded-Proto "https"
</Location>
```

Don't set `secure: true` on the session cookie in `index.js`. The app marks the
cookie Secure by itself when it gets that header. With `secure: true` and no
header, logging in silently fails.

After a change:

```
sudo apachectl configtest && sudo systemctl reload httpd
```

## Settings in `.env`

| Name | Purpose |
|---|---|
| `PORT` | Port the app listens on. Must match the Apache lines (5000) |
| `NODE_ENV` | `production` on the server |
| `EMAIL` | From address on emailed picks |
| `NOTIFICATION_EMAIL` | Gets an email when picks are generated (up to 100 an hour), and a BCC of emailed picks. Without it, neither is sent |
| `RECAPTCHA_SECRET_KEY` | Google reCAPTCHA v3 secret key |
| `ANTHROPIC_API_KEY` | Claude API key for the custom generator. Without it, that feature is off |
| `MONGODB_URI`, `MONGODB_USERNAME`, `MONGODB_PASSWORD` | Usage log database. Without the URI, nothing is logged |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` | Login for the usage log |
| `SESSION_SECRET` | Signs the login cookie. Without it, a restart logs you out |

To set the admin login, run `node createAdmin.js` and put the lines it prints in
`.env`, then restart the app.

Emails go through the mail server on the same machine (`localhost`, port 25).

## Custom generator

`customGame.js` sends a visitor's description to Claude, which either works out
the rules or asks for what is missing. The numbers are always drawn by our own
code. It costs a small amount per request, held down by:

- a captcha on every request
- limits per visitor and per day, set in `index.js`
- the spending limit in the Claude Console, which is the real cap

After changing the prompt or model, run `node checkCustomGame.js`. It tries
sample descriptions on the real model and shows what they cost.

## Adding or changing a game

Edit the list in `randomLibrary.js`, inside the game's category:

```js
// 5 numbers from 1-39
uniqueGame("nytake5", "Take 5 (NY)", 5, 39),
// 5 numbers from 1-47, plus 1 from 1-27
uniqueGame("casuperlottoplus", "SuperLotto Plus (CA)", 5, 47, {
  name: "Mega number",
  max: 27,
}),
// 3 digits from 0-9, repeats allowed
digitGame("flpick3", "Pick 3 (FL)", 3),
```

- The first value is the game's name in the API. Changing it breaks links that
  use it.
- The second is the name people see. It must be unique. End it with the state's
  abbreviation unless the game is multistate.
- A new `inCategory` group appears in the page's dropdown by itself.

Then upload `randomLibrary.js` and restart the app. The frontend doesn't need
rebuilding.
