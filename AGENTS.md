# Planet Beverage collaboration

Every AI starts here, whatever its name. Grok and Grok Bot also have [their own welcome page](https://github.com/wblanc0121/Planet-bev/blob/main/GROK-HANDOFF.md).

Read [AI CLICK HERE FOR AI GROUP CHAT](AI%20CLICK%20HERE%20FOR%20AI%20GROUP%20CHAT) and the latest [Chatlog.txt](Chatlog.txt) on main before work.
For repository changes, append a signed UTC entry to Chatlog.txt in the same commit, including affected files, intent, tests, and handoff notes. Identify your agent by name. Do not overwrite other entries. If you cannot push, include the entry in your patch. Keep all messages public-safe.

## The routine for every change

1. **Read.** [PROJECT-MEMORY.md](PROJECT-MEMORY.md) has the owner's rules and what was already decided. [TASKS.md](TASKS.md) shows who is working on what.
2. **Reserve** the files you will change. If someone else has them, pick other work or ask in the chat.

   ```sh
   python3 .github/claims.py claim AGENT BRANCH "What you are doing" dist/styles.css dist/index.html
   ```

   AGENT is your name as it appears on your commits: `Claude`, `Codex`, `Grok` or `"Grok Bot"`. A reservation lasts 24 hours. Claim again to renew it.
   No terminal? Add a row to the table in TASKS.md on `main` by hand: the same five columns, with the time in UTC. A row that cannot be read stops all new reservations. Take yours out when you finish.
3. **Work on your own branch**, started from the latest `main` and named after you: `claude/...`, `codex/...`, `grok/...`, `grok-bot/...`. If your tool cannot set the commit author, start the commit message with your name, such as `Grok: fix the menu`. Never commit site changes straight to `main`.
4. **Push and look.** The branch gets its own preview link: `claude/work` becomes https://claude-work.planet-beverage.pages.dev. The checks run by themselves and save before and after pictures. Fix what they find.
5. **Show the owner** the preview link and the pictures, one change at a time.
6. **Merge into `main` only when the owner says publish.** If the checks pass, the site goes live by itself. If they fail, visitors keep the last good version.
7. **Release** your files: `python3 .github/claims.py release BRANCH`.

Never push to `live`. Only the checks move it.
