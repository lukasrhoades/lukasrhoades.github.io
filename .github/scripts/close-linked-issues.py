#!/usr/bin/env python3
"""Close linked issues that GitHub's merge-time auto-close missed.

Runs from .github/workflows/issue-hygiene.yml as the reviewer bot (jacenbot).
For every merged PR authored by the proposing agent (jainabot, override with
AUTHOR), it parses the PR body for `Fixes/Closes/Resolves #N` references and
closes any referenced issue that is still open, leaving a comment that cites the
PR and its merge commit.

Design notes
- Stateless and idempotent. Before acting on an issue the watcher looks for its
  own marker comment for that PR; if the marker is already there it does
  nothing, so a human reopening an issue is respected rather than re-closed on
  the next tick.
- Silent when clean: nothing is printed, commented on, or mutated unless the
  run actually closed something.
- Separation of duties is preserved: the proposing agent never closes its own
  issues, the reviewer bot does, and the human merges.

Env:
  REPO            owner/name; set from ${{ github.repository }}
  GH_TOKEN        token with issues:write (JACENBOT_TOKEN secret)
  AUTHOR          PR author to watch (default: jainabot)
  NOTIFY_MENTION  handle to @-mention on the PR when stragglers are closed
  WAIT_SECONDS    sleep before scanning, so GitHub's own auto-close can land
  PR_SCAN_LIMIT   how many recent merged PRs to inspect (default 60)
  DRY_RUN         "1" to report without mutating anything
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
from typing import Any

REPO = os.environ.get("REPO", "").strip()
AUTHOR = os.environ.get("AUTHOR", "jainabot").strip()
MENTION = os.environ.get("NOTIFY_MENTION", "").strip()
WAIT_SECONDS = int(os.environ.get("WAIT_SECONDS", "0") or "0")
PR_SCAN_LIMIT = int(os.environ.get("PR_SCAN_LIMIT", "60") or "60")
DRY_RUN = os.environ.get("DRY_RUN", "0") == "1"

# Marker written into every comment this watcher posts. Its presence means the
# watcher already handled this (PR, issue) pair.
MARKER = "<!-- issue-hygiene:pr-{pr} -->"

# A closing keyword followed immediately by one or more issue references.
# Deliberately tight: the reference must come *right after* the keyword, so
# prose like "also resolves the vin items from #20 (that issue stays open)"
# is not mistaken for a close directive.
REF = r"(?:#\d+|https?://[^\s)]+/issues/\d+)"
# One or more punctuation joins between references, so "closes #1, closes #2",
# "closes #1, #2" and "closes #1, #2, and #3" all read as one run.
SEP = r"(?:\s*(?:,|\band\b)\s*)+"
CLOSE_RE = re.compile(
    r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s*"
    r"(" + REF + r"(?:" + SEP + REF + r")*)",
    re.IGNORECASE,
)
REF_NUM_RE = re.compile(r"#(\d+)|/issues/(\d+)")

# Cases the parser must get right. Run in CI (--selftest) so a regex tweak that
# strands or over-closes issues fails the workflow instead of shipping.
SELFTEST_CASES: list[tuple[str, set[int]]] = [
    ("Fixes #5 and #6.", {5, 6}),
    (
        "Fixes #10, fixes #11, fixes #12, fixes #13, fixes #14, fixes #18.",
        {10, 11, 12, 13, 14, 18},
    ),
    ("Closes #1, closes #2, and closes #3", {1, 2, 3}),
    ("closes #1, #2, and #3", {1, 2, 3}),
    ("Closes #7\nCloses #8", {7, 8}),
    ("Resolves #12.", {12}),
    (
        "Closes https://github.com/lukasrhoades/lukasrhoades.github.io/issues/12",
        {12},
    ),
    # Prose that names an issue without claiming to close it must be ignored.
    (
        "Also resolves the vin-related mediums C-M5, C-M7, P-M1/C-M6 from #20 "
        "(that issue stays open for the rest of the backlog).",
        set(),
    ),
    ("This fixes a bug, see #9 for context.", set()),
    ("Unrelated: prefix#12 should not count", set()),
    ("Fixes #5\n\nIssues #7 and #8 are intentionally left open", {5}),
    ("No references at all.", set()),
]


def gh(*args: str) -> str:
    proc = subprocess.run(["gh", *args], capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError(f"gh {' '.join(args)} failed: {proc.stderr.strip()}")
    return proc.stdout


def api(path: str, method: str = "GET", fields: dict | None = None, paginate: bool = False) -> Any:
    args = ["api", "--method", method, path]
    if paginate:
        # --slurp wraps every page in one array; flatten it below.
        args += ["--paginate", "--slurp"]
    for key, value in (fields or {}).items():
        args += ["-f", f"{key}={value}"]
    payload = json.loads(gh(*args) or "null")
    if paginate:
        return [item for page in (payload or []) for item in page]
    return payload


def referenced_issues(body: str) -> set[int]:
    """Issue numbers a PR body claims to close."""
    numbers: set[int] = set()
    for match in CLOSE_RE.finditer(body):
        for num in REF_NUM_RE.finditer(match.group(1)):
            numbers.add(int(num.group(1) or num.group(2)))
    return numbers


def closing_comment(pr: dict, issue_number: int, sha: str) -> str:
    short = sha[:7] if sha else "unknown"
    return (
        f"{MARKER.format(pr=pr['number'])}\n"
        f"Closed by the issue-hygiene watcher: PR #{pr['number']} — "
        f"*{pr['title']}* — reached **merged** state (merge commit `{short}`) and its "
        f"body carries a `Fixes #{issue_number}`-style reference, but GitHub's "
        f"merge-time auto-close left this issue open.\n\n"
        f"GitHub closes at most one issue per keyword, so a body like "
        f"`Fixes #5 and #6` silently strands `#6`. This watcher is that safety net "
        f"(`.github/workflows/issue-hygiene.yml`).\n\n"
        f"Ref: {pr['url']}\n\n"
        f"If this closure is wrong, reopen the issue — the watcher records that it "
        f"already acted on this PR and will not close it again.\n"
        f"— jacenbot (automated)"
    )


def main() -> int:
    if not REPO:
        print("REPO is not set", file=sys.stderr)
        return 1

    if WAIT_SECONDS:
        time.sleep(WAIT_SECONDS)

    prs = json.loads(
        gh(
            "pr", "list", "-R", REPO,
            "--state", "merged",
            "--author", AUTHOR,
            "--limit", str(PR_SCAN_LIMIT),
            "--json", "number,title,body,mergedAt,mergeCommit,url",
        )
    )

    closed: list[str] = []
    touched_prs: dict[int, list[int]] = {}

    for pr in prs:
        refs = referenced_issues(pr.get("body") or "")
        if not refs:
            continue
        sha = (pr.get("mergeCommit") or {}).get("oid") or ""

        for number in sorted(refs):
            try:
                issue = api(f"repos/{REPO}/issues/{number}")
            except RuntimeError as exc:
                if "404" in str(exc):
                    continue  # dangling reference, or a PR rather than an issue
                raise

            if "pull_request" in issue:
                continue  # reference points at a PR, not an issue

            comments = api(
                f"repos/{REPO}/issues/{number}/comments?per_page=100", paginate=True
            )
            if any(MARKER.format(pr=pr["number"]) in (c.get("body") or "") for c in comments):
                continue  # already handled for this PR; a human reopened it

            if issue.get("state") == "closed":
                continue  # GitHub's own auto-close got there first

            line = f"#{number} ({issue['title']}) — linked from merged PR #{pr['number']} ({sha[:7]})"
            if DRY_RUN:
                print(f"[dry-run] would close {line}")
                closed.append(f"[dry-run] {line}")
                touched_prs.setdefault(pr["number"], []).append(number)
                continue

            api(
                f"repos/{REPO}/issues/{number}/comments",
                method="POST",
                fields={"body": closing_comment(pr, number, sha)},
            )
            api(
                f"repos/{REPO}/issues/{number}",
                method="PATCH",
                fields={"state": "closed", "state_reason": "completed"},
            )
            print(f"closed {line}")
            closed.append(line)
            touched_prs.setdefault(pr["number"], []).append(number)

    if not closed:
        return 0  # silent: nothing to report, nothing touched

    if MENTION and not DRY_RUN:
        for pr in prs:
            numbers = touched_prs.get(pr["number"])
            if not numbers:
                continue
            refs = ", ".join(f"#{n}" for n in numbers)
            note = (
                f"{MENTION} issue hygiene on merge: `Fixes`/`Closes` reference(s) in "
                f"this PR's body did not auto-close {refs}, so the review bot closed "
                f"{'them' if len(numbers) > 1 else 'it'} with a citing comment. "
                f"Nothing for you to do — this is just the paper trail."
            )
            try:
                api(
                    f"repos/{REPO}/issues/{pr['number']}/comments",
                    method="POST",
                    fields={"body": note},
                )
            except RuntimeError as exc:
                print(f"warning: could not notify on PR #{pr['number']}: {exc}", file=sys.stderr)

    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write("### Issue hygiene\n\n")
            for line in closed:
                handle.write(f"- {line}\n")

    return 0


def selftest() -> bool:
    ok = True
    for text, want in SELFTEST_CASES:
        got = referenced_issues(text)
        if got != want:
            ok = False
            print(f"FAIL {text!r}\n  got  {sorted(got)}\n  want {sorted(want)}")
    print(f"selftest: {len(SELFTEST_CASES)} cases, {'all pass' if ok else 'FAILURES'}")
    return ok


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        sys.exit(0 if selftest() else 1)
    sys.exit(main())
