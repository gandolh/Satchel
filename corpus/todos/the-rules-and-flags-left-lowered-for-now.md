---
title: The rules and flags left lowered for now
created: 2026-12-01
status: done
tags: [house-style]
---

# The rules and flags left lowered for now

Until 2026-12-01 each of these sat in its config as a dated comment. The no-comments pass (house style rule 24) took
the comments out, and a lowered rule or a flag left off now keeps its "what turns it back" here. Close an item when the
config is back to the house default; the todo closes with the last one.

- **`eslint.config.js`.** A warning for now (2026-11-11): the CLI's entry hands process.env to main(). The server's files read the environment through config.ts only, so the rule is an error everywhere else.
  Promoted 2026-12-09 to [brief 14](../briefs/done/14-the-thread-stays-at-the-bottom-when-its-scroller-shrinks.md), built 2026-12-09; the config is back to the house default, so the todo is done.
