# The extension owns group names

Date: 2026-12-28

Status: accepted

## Decision

While automatic grouping is on, auto-tab names every tab group. It does not track or preserve names that users give groups themselves.

The extension is opinionated. Someone who wants to name their own groups is not its target user.

## Consequences

- A group the user has named, such as "Work", is renamed after the most common site in it.
- A tab in that group moves to its site's group when it loads.
- The extension finds a site's group by reading the group's title, so it stores no separate record of group ownership.
- If most tabs in the Github group are from YouTube, it becomes the Youtube group. The next GitHub tab starts a new Github group.

This does not apply while grouping is off. Renaming groups then is a bug, tracked in [#4](https://github.com/HarNys/auto-tab/issues/4).
