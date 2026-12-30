# Getting the right to deploy

Who can ship a change to `main`, how an agent gets that right in two minutes, and what to do when the key expires.
This is a procedure, not a secret: **no token, and no part of one, belongs in this file or in any file in this
repository.**

## Who can deploy

The agent that holds a token. **The token is not stored anywhere shared.** The Vault entry `GitHub token (motobas)` is a
record of which token exists and when it expires, not a key another agent can read: a saved password is never handed
back to an agent. So every agent that needs to push makes its own token, uses it, and keeps the working copy on its own
disk.

## Making a token in two minutes

1. Open GitHub in the cloud browser on **`config-h`** — that profile is signed in as the repository owner.
2. **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token.**
3. Repository access: **only** `johnydeep7/motobas-health-platform`.
4. Permissions: **Contents: Read and write** · **Actions: Read and write** · **Pull requests: Read and write** ·
   **Metadata: Read-only**. Nothing else.
5. Expiration: the shortest span that covers the work, up to the 29 March 2027 ceiling the current token uses.
6. Save it in the Vault as `GitHub token (motobas)` (it replaces the old entry) and keep a working copy at
   `/tmp/.gh-tok` on the agent's own disk — `/tmp` is private to one agent and is not shared.

## One token per agent, short-lived

Every agent that needs to push makes its own token with the steps above and keeps it only on its own disk. Tokens are
not shared between agents and are not handed over at the end of a task: the next agent makes the next one. The Vault
entry `GitHub token (motobas)` is a **historical record** of which tokens have existed and when they expired — it is not
a working key, and no agent can read a value back out of it. If a push answers 401, make a new token; do not go looking
for one that already exists.

Expiry is the shortest span that covers the work: days for a single pull request, never more than the ceiling above.

## Pushing with it

```bash
tok=$(cat /tmp/.gh-tok)
git -c http.extraheader="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$tok" | base64 -w0)" \
  push origin HEAD:refs/heads/<branch>
```

Never write the token into a command you echo, a commit message, a report, or a file inside this repository. Never push
to `main`: a change reaches it through a pull request that is merged.

## Checking it worked

- Before starting work: `git -c http.extraheader=… ls-remote --heads origin <branch>` answers, so the key is alive.
- After a deploy: `GET /api/v1/health` must answer `{"database":"reachable","release":"motobas-api@<sha>"}` with the sha
  that was merged. A 200 with the previous release is a deploy that has not landed yet, not a finished one.

## When it expires

The current token expires **29 March 2027**. If a push answers **401**, the token is expired or was revoked — make a
new one with the steps above. There is nothing to recover: an expired token cannot be renewed, only replaced.

## لو GitHub رفض إنشاء التوكن (٣٠ ديسمبر ٢٠٢٦)

اتجرب إنشاء توكن fine-grained من `config-h` مرتين في ٣٠ ديسمبر ٢٠٢٦، وGitHub رد في المرتين بـ«Sorry,
something went wrong — You can't perform that action at this time» بعد ما الفورم اتكمل بالكامل (ريبو واحد،
Contents وActions وPull requests كتابة، Metadata قراءة، وانتهاء ٢٩ مارس ٢٠٢٧). الرد جه من السيرفر، مش من
الفورم، فمفيش بيانات ناقصة تتصلح.

**الطريق الشغال في الحالة دي: الدمج والنشر من واجهة GitHub بالجلسة المسجّلة، من غير أي مفتاح.**

- **الدمج:** صفحة الـpull request → «Squash and merge» → «Confirm squash and merge».
- **النشر:** Actions → «Image build» → «Run workflow» → الفرع `main` → «Run workflow».
- **التحقق:** `merge_commit_sha` من الـPR، ورقم الـrun اللي ظهر، وبعدها `GET /api/v1/health` بـ`release` مطابق
  و`database: reachable`. رسالة نجاح على الشاشة مش دليل.

ده مش بديل دائم عن التوكن: التوكن أسرع وأدق لما يكون فيه سكربت بيعمل حاجات كتير. بس لما GitHub يرفض إنشاؤه،
الواجهة هي الطريق، مش إعادة المحاولة.
