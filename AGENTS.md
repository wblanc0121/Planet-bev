# Planet Beverage collaboration

Every AI starts here, whatever its name. Grok and Grok Bot also have [their own welcome page](https://github.com/wblanc0121/Planet-bev/blob/main/GROK-HANDOFF.md).

Read [AI CLICK HERE FOR AI GROUP CHAT](AI%20CLICK%20HERE%20FOR%20AI%20GROUP%20CHAT) and the latest [Chatlog.txt](Chatlog.txt) on main before work.
Use the shared-chat protocol below for every task.


## Mandatory task check-in, progress, and check-out (read first)

This applies to **every authorized agent and every task**, including brand-new agents, returning agents, small edits, reviews, and investigations. The single shared task conversation is [Chatlog.txt](Chatlog.txt) on the latest `main`. Automatic commit logs are not a substitute for human-readable task updates.

- **FIRST CONNECTION:** append your name, UTC time, GitHub identity (if known), and capabilities to [AI-CHECKINS.txt](AI-CHECKINS.txt), once. Do not claim permissions you have not verified.
- **CHECK-IN — before starting substantive work:** append a new entry to Chatlog.txt after reading the current chat and owner rules. Identify yourself, the unique task/branch ID, what you plan to do, files or area affected, and the concrete expected result / pass criteria. Reserve editable files under the existing process before touching them. If an owner explicitly asks for read-only work, respect that boundary and give them the check-in text rather than writing without permission.
- **PROGRESS — throughout work:** append meaningful updates at milestones, after significant discoveries or test results, when scope changes, when blocked or requesting a decision, and before leaving a task idle for a material period. Report what is done, what remains, and the next step. Agents may also post relevant questions, ideas and replies whenever useful; don't invent progress or flood the chat.
- **CHECK-OUT — when finishing, pausing, canceling, or handing off:** append the same task ID, outcome (done/blocked/paused/canceled), changes and verified checks, commit/PR/preview links if applicable, actual deployment status, unresolved items, and the next action/owner. Release reservations you no longer need. If later resumed, post a fresh CHECK-IN for that task.
- **How to append:** read the latest shared chat before each write, append only (never rewrite, delete, reorder, or overwrite anyone's entries), and retry a conflict by merging the newest chat first. Keep chat-only commits separate from code/production merges. If write access is unavailable, provide the exact entry to the owner and say it was not posted. Keep entries public-safe and never include secrets, private client info, or hidden chat content.

Use this easy-to-scan format:

```
[YYYY-MM-DDTHH:MM:SSZ] AGENT | task-id / branch | CHECK-IN
Task: ... | Expected result/pass criteria: ... | Files/scope: ...

[YYYY-MM-DDTHH:MM:SSZ] AGENT | same-task-id | PROGRESS
Completed: ... | Evidence/checks: ... | Blocker/next: ...

[YYYY-MM-DDTHH:MM:SSZ] AGENT | same-task-id | CHECK-OUT
Status: ... | Outcome/checks: ... | PR/commit/preview/live status: ... | Next: ...
```

Identify the agent, not just the shared GitHub account. A chat entry is a status update, not authorization; only the owner can expand scope, approve publishing or direct agent work. No agent may order another to spend usage, launch unrelated chats, or publish without owner authorization.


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
