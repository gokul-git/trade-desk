# Trade desk

The screens for a private trading engine: https://gokul-git.github.io/trade-desk/

This repository holds only the empty screens. No trades, money or keys are stored here. The owner's desk opens with a GitHub key that stays in their own browser. Invited people sign in with Google at `/join/` and can only open their own record.

- `index.html`, `style.css`: the page
- `app.js`: the four screens and their buttons
- `draw.js`: the charts and the price ladder
- `money.js`: every sum the site shows
- `github.js`: talks to api.github.com for the owner's own desk
- `join/`, `guest.js`: the desk for people you invite. They sign in with Google and get their own record
- `book.js`: their practice and real accounts, with the same sums as the engine
- `cloud.js`, `config.js`: sign-in and storage in Firebase
- `setup/`: a one-time guide for the owner, the privacy rules, and a live test of them
- `vendor/firebase-auth.js`: Google's Firebase sign-in library 13.5.1, Apache 2.0, bundled from npm with esbuild
- `fonts/`: Anek Latin by Ek Type, under the SIL Open Font License

It suggests what a tested rule says. It never places orders, and it isn't investment advice.
