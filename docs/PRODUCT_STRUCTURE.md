# Rebunar product structure

Status: initial product-navigation decision, 2026-12-18.

This document records the first approved product-scope pass. It is intentionally conservative: navigation and discoverability may change before feature modules, routes, APIs, or stored data are removed.

## Core product

1. **Home** — the platform landing area. Its future purpose is discovery: recommended works, continue reading, featured creators, and selected community posts. Personal workspace customization can remain, but should not be the only value on the screen.
2. **Reader** — the primary content product: novels, webtoons, reading library, work pages, and the creator studio for publishing works and chapters.
3. **Communities** — discussion and creator activity around works, topics, and groups. It should complement the Reader rather than duplicate its catalog.
4. **Profiles** — identity and portfolio: public profile, works, and account settings.
5. **Users directory** — a supporting discovery tool for finding members and opening public profiles.

## Deferred or secondary areas

- **Store** — not a primary destination yet. The current catalog is a small launcher for external web apps, not a marketplace of Rebunar content. Keep its implementation and route intact while the product direction is reconsidered.
- **Favorites** — reassess whether this should become a unified saved-items/library feature or be folded into Reader. Do not delete saved data or tables during this decision.
- **Creator hub** — the current creator placeholder duplicates the real author studio inside Reader. The author studio remains available through Reader and account settings; the placeholder is not a primary destination.
- **Search and notifications** — keep their routes and future scope, but do not expose header shortcuts until they provide useful working flows.
- **Chats** — defer public launch and primary navigation while the operator's legal, organizational, and data-retention obligations are reviewed. The existing chat implementation and backend are preserved for now; this navigation change does not disable endpoints, erase messages, or establish that any legal requirement is or is not applicable.

## Navigation decision

The primary navigation is limited to Home, Reader, and Communities. The Users directory is secondary. Profile remains accessible from the account avatar in the header.

Store, chat, favorites, and the creator placeholder are removed from primary navigation, not deleted from the codebase. Search and notification shortcuts are hidden until their screens become functional.

## Safety rules for future product changes

- Prefer hiding an unfinished destination over deleting its route, data, or backend.
- Do not remove database tables, message history, user data, or production endpoints as part of navigation cleanup.
- Before enabling public messaging, obtain a jurisdiction-specific legal review of the operator's actual service model, registration status, data categories, retention requirements, and procedures.
- Build the initial content supply before inviting a broad audience: at least one polished original novel, a short webtoon pilot if feasible, and a small set of curated community/editorial posts.
- Keep the web and Android clients on the same feature and API behavior.
