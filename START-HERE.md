# Start here

## 1. One-time setup (before you start)

Install Node.js 22 or newer, Claude Code and ffmpeg. Then unzip this folder, open a terminal inside it and log in to Vercel:

```
npx vercel login
```

This is the only step that Claude Code cannot do for you. If you skip it, the site is published with a temporary link that expires unless you claim it.

## 2. Start Claude Code

```
claude --permission-mode auto
```

Accept the "trust this folder" question. It activates the permissions in `.claude/settings.json`.

Auto mode runs without asking for normal work and uses a safety check to block dangerous actions. The settings file also pre-approves building, testing, ffmpeg and deploying to Vercel. It blocks `git push`, `sudo`, and deleting Vercel projects.

## 3. Paste this message

> Read PROMPT.md completely, then build the whole project from Stage 1 to Stage 5 without stopping. You are the director: use the agents in .claude/agents and run them in parallel where Section 14 says so. Do not ask me questions; write your decisions in DECISIONS.md and keep going. I approve deploying this site publicly to Vercel production as the project happy-new-year-2027. After it is live, export the 4K videos. Finish only when every item in Section 16 is complete, then send me the live link.

## 4. If it stops

Usage limit, closed laptop or lost internet: open the same folder, run `claude --continue --permission-mode auto`, and paste:

> Read PROGRESS.md and DECISIONS.md, then continue until Section 16 is complete.

Keep the computer awake and plugged in, especially during the 4K export.

## Want to personalise it first?

Edit the values in Section 0 of `PROMPT.md`: names, wish, music file and skyline.
