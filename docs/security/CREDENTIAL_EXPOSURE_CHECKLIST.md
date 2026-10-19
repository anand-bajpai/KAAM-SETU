# Credential exposure — operational checklist

Status: **OPEN. Owner action required.** This checklist does not change any production credential, database,
or Git history. Each step must be carried out and recorded by the account owner. No secret value appears in
this document, and none should be pasted into tickets, chat, logs, or commit messages while working through it.

Related: `PHASE_17_DEEP_SECURITY_ARCHITECTURE_AUDIT.md` (P0-2, P0-3), `PHASE_18_WORKER_PRIVACY_FIX.md`.

## A. What was exposed (facts from the repository)

1. **MongoDB Atlas database credential, in Git history.** A connection string with an embedded username and
   password was committed as an example value in `backend/.env.example`. The credential-bearing revisions are in
   commits **`a7bf4c5`** and **`1758c01`**, both dated **2026-08-01**. The path was touched again by later commits
   through **`938b091`** (2026-08-19), where the credential no longer appears. The file is absent at the current
   HEAD. History is shared with every clone and with the `main`, `deploy`, and `deenu/deploy` branches on
   `origin`, because those branches contain the commits.
2. **Live-looking credentials inside the uploaded project archive** (`backend/.env`, `frontend/.env`). These are
   not tracked by Git and never appeared in history, but anyone who received the archive has them. Categories
   affected: JWT signing secret; Razorpay key ID, key secret, and webhook secret; SMTP username and password;
   Cloudinary API key and secret; super-admin email and password; the production `MONGO_URI`.

No Razorpay live key value was found in tracked files or history. The only Razorpay strings in history are
prefix mentions in comments. Private-key blocks and AWS-style keys were not found.

## B. Immediate containment (today)

- [ ] Treat the Atlas credential in A1 as compromised. Do not wait for the history question to be settled.
- [ ] Rotate the Atlas database user's password, or create a new least-privilege database user and delete the
      exposed one. Prefer the new-user approach, because it also invalidates any copy of the old connection
      string.
- [ ] Update `MONGO_URI` in the hosting provider's secret store (Render environment), not in any file in the
      repository. Redeploy, then confirm the application connects with the new user.
- [ ] Restrict the Atlas IP access list to the hosting provider's egress addresses, or record why it is open.
- [ ] Rotate every category in A2 — JWT signing secret, Razorpay key and webhook secret, SMTP password, Cloudinary
      secret, and super-admin password — and store the new values only in the secret stores.
- [ ] After rotating the JWT secret, every existing access token becomes invalid. Plan for users to sign in again,
      and make sure the refresh flow handles it.
- [ ] Rotate the super-admin password through the project's reset script, supplying the new value from the secret
      store. Do not place the new value in a file, command history, or chat.

## C. Review database access logs

- [ ] In the Atlas project, review the activity feed and, where the tier allows, database access logs, from
      **2026-08-01** (first exposure) to the date of the rotation.
- [ ] Look for: connections from addresses outside the hosting provider and the owner's own networks; logins by
      the exposed user from unexpected regions; bulk reads or exports, especially of `users`, `bookings`,
      `payments`, and `workerProfile` data; new database users, roles, or IP access-list entries; changes to
      cluster settings, backups, or alerts; deleted or modified documents.
- [ ] Record the date range reviewed, the source addresses seen, and the conclusion, in a dated note kept with
      the incident record. Do not copy customer data into that note.
- [ ] If anything suspicious appears, escalate: preserve the logs, decide whether personal data was accessed,
      and assess notification obligations with legal counsel. Do not start that process from this checklist
      alone.

## D. Check for other exposed or misused credentials

- [ ] **Razorpay dashboard**: review payments, refunds, payouts, webhook endpoints, and API keys for changes the
      team did not make. Confirm the webhook endpoint URL is the production one. Rotate keys (B).
- [ ] **SMTP provider**: review sending logs for messages the application did not send, and check for new sender
      or domain changes. Rotate the password (B).
- [ ] **Cloudinary**: review usage and any unexpected uploads or deletions. Rotate the API secret (B).
- [ ] **Render**: review the environment-variable change history and deployment history, and check who has access
      to the service.
- [ ] **GitHub**: review the audit log for the repository, forks, deploy keys, personal access tokens, and any
      webhook added since 2026-08-01.
- [ ] **Local copies**: identify everyone who received the uploaded archive or a clone made after 2026-08-01, and
      ask them to delete local copies of `.env` files and of the archive.

## E. Keep sensitive values out of future tracked files and archives

- [ ] Add `.env.example` files that contain placeholders only, such as `<your-atlas-user>` and `<password>`. A
      real-looking host name in an example is itself a finding; use an obviously fake host such as
      `cluster.example.invalid`.
- [ ] Use test fixtures with fake hosts. Two backend test files currently use Atlas-shaped test URIs (see Phase 17,
      P3-8); replace them with the fake host.
- [ ] Add a secret scanner to CI that runs on every pull request, and make it fail the build. Choose the tool and
      approve the dependency before adding it.
- [ ] Add a pre-commit hook that blocks `.env` files and high-entropy strings, for every contributor.
- [ ] When packaging an archive for sharing, exclude `.env*`, `node_modules`, and build output. The packaging
      procedure should be written down and checked, not remembered.
- [ ] Rotate immediately any value that is ever committed, even if it is later removed.

## F. Git-history cleanup (decide after B, do not run automatically)

Removing the value from history does not undo the exposure, because clones, forks, CI caches, and GitHub's own
cached views keep copies. Rotation in B is mandatory whether or not history is rewritten. History rewriting is
disruptive, so it should happen only after the team has agreed.

Plan, to be executed only with explicit approval:

1. Decide scope. Rewriting only the affected blobs (for example with `git filter-repo` and an expression file
   that replaces the exposed string with a placeholder, or by removing the path from the affected commits)
   changes the hash of every descendant commit. Document the choice.
2. Take a complete mirror backup of the repository before any rewrite, and store it outside the repository.
3. Rewrite in a fresh clone, never in a working copy. Verify the result with a secret scanner and by searching
   for the exposed host name with a count only.
4. Coordinate with every contributor: announce a freeze window, the rewrite time, and the re-clone steps. Anyone
   with local branches must rebase or re-clone; nothing should be merged into the old history.
5. The `deploy` branch is likely what the hosting provider builds from. Coordinate with that deployment before
   force-pushing it, and confirm that the next deployment is still correct afterwards.
6. Force-push only the branches named in the plan, after temporarily lifting branch protection, and restore the
   protection afterwards. Record who did it and when.
7. Ask GitHub support to purge cached views and unreachable objects for the repository, and check pull-request
   refs (`refs/pull/*`) and forks.
8. Verify: the scanner passes on all refs, a fresh clone contains no exposed value, and the application deploys and
   connects with the rotated credentials.

## G. Closure criteria

The incident can be closed only when all of the following are recorded:

- [ ] Atlas credential rotated or replaced, and the old one confirmed invalid.
- [ ] Access-log review completed, with the date range, source addresses, and conclusion written down.
- [ ] Every credential category in A2 rotated, and each new value stored only in the secret store.
- [ ] Third-party dashboards (B, D) reviewed and recorded.
- [ ] Owner has decided on history cleanup, and the decision is recorded (including "no cleanup, rotation is
      sufficient" if that is the decision).
- [ ] Preventive controls in E are in place, or have a named owner and a date.

Owner: ____________________  Date started: ____________  Date closed: ____________
