# Rebunar product and button audit

Audit date: 2026-12-19  
Audited source revision: `6d30cf1bd5fc012b71ab48a17a613bc7e96decf4` (after PRs #350 and #351 were merged; source-level follow-up).  
Scope: current Vite application served at `/new`, its frontend modules, connected Flask route modules, existing tests, and the navigation/route registration. This is a source-level audit. A control is marked **implemented in code** when its handler and API path exist; this is not a claim that the live production interaction was manually exercised. Production/browser verification is tracked separately below.

## Status vocabulary

- **Implemented in code** — handler and corresponding API/local action are present; automated coverage may still be incomplete.
- **Partial / placeholder** — some UI or behavior exists, but the promised user outcome is not implemented.
- **Hidden / deferred** — route/module remains in the application but should not be a public destination yet.
- **Risk / defect** — behavior conflicts with the approved product direction or creates a correctness, safety, or usability concern.
- **Runtime check required** — source inspection cannot establish real production behavior.

## Executive summary

| Area | Source-level status | Decision |
|---|---|---|
| Authentication | Login/register handlers exist; UI now enforces 8–128 characters, matching backend policy | Keep; verify end-to-end and production registration flow |
| Home | Personal wallpaper workspace and app launcher; built-in app grid is empty, dock defaults to Home/Profile, and no discovery feed is rendered | Keep personalization as optional layer; replace empty launcher-first landing with useful discovery content |
| Reader catalog | Published novel/webtoon catalog, client-side search, detail, chapters, library | Core; improve metadata, filters and robust reader controls |
| Reader studio | Drafts, cover upload, chapters, previews, publish/delete, webtoon page manager | Core; test full lifecycle and recovery from partial uploads |
| Communities | Posts, group list, join/leave, owner edit/delete | Core; add moderation, pagination and real community detail/management |
| Profile | Avatar, cover, display-name/bio editor, customization entry, settings/info/logout | Keep; avatar/frame catalog is placeholder; privacy controls missing |
| Users | Search, pagination, public profiles, online indicator | Secondary; keep but don't make primary |
| Messages | Large private messenger implementation with media, voice, location, polls, reactions, contacts and deletion | Defer public exposure; remove accidental entry points, do not delete data/backend |
| Favorites | Note composer and attachment UI, but save is not persistent | Hide/defer; merge intended saved works into Reader library |
| Store | Two external web-app shortcuts (Pinterest and ChatGPT), local install shortcut | Deprioritize; not a Rebunar marketplace |
| Search, notifications, mail, creator hub, game studio | Honest placeholders | Keep routes only if needed; don't expose as product destinations |
| Statistics | Account totals/history and embedded user directory | Internal/admin-only decision needed; verify access policy |

## Navigation and routing audit

| Control / route | Current behavior in source | Status | Decision |
|---|---|---|---|
| Header Rebunar wordmark | Static branding; not a home navigation button | Partial | Make brand/logo return to Home, or clearly keep as static wordmark |
| Header avatar | Routes to own profile; avatar updates on auth changes | Implemented in code | Keep |
| Sidebar Home | Routes to `home` | Implemented in code | Keep |
| Sidebar Reader | Routes to `reader` | Implemented in code | Keep |
| Sidebar Communities | Routes to `communities` | Implemented in code | Keep |
| Sidebar Users | Routes to `users` | Implemented in code | Keep as secondary |
| Mobile Home / Reader / Communities | Same routes as desktop | Implemented in code | Keep |
| Mobile “Ещё” | Opens a menu containing Users; closes after route selection/outside click | Implemented in code | Keep; verify small-screen layout |
| Home dock “Чаты” | Removed from default dock layout by PR #347; route and data remain | Hidden / deferred | Keep private messaging inaccessible from primary shortcuts pending review |
| Home dock “Поиск” | Removed from default dock layout by PR #347; route remains | Hidden / deferred | Keep hidden until unified search is functional |
| Home dock “Избранное” | Removed from default dock layout by PR #347; route remains | Hidden / deferred | Keep hidden until persistent saved items exist |
| Home dock “Главная” / “Профиль” | Remain as the two default dock shortcuts; three other slots are empty | Implemented in code | Keep; test saved-layout migration and touch interactions |
| Direct hash routes | Router registers Store, Messages, Favorites, Creators, Mail, Search, Notifications, Composer, Settings, Statistics, Users and user profile | Hidden / deferred | Review direct access and authorization; hidden navigation is not access control |
| Browser back/forward | Router handles popstate and restores registered routes | Runtime check required | Test on Android WebView and browser, including nested work/chapter screens |

## Authentication

| Control / function | Current behavior | Status | Required work |
|---|---|---|---|
| Login form | Calls login, then fetches current user, sets session state and enters app | Implemented in code | Test correct/incorrect credentials, expired session and slow network |
| Register/login switch | Re-renders form in selected mode | Implemented in code | Keep |
| Register button | Creates account, then logs in and fetches user | Implemented in code | Test duplicate username, invalid input and interrupted registration |
| Password field | UI enforces 8–128 characters; registration/login autocomplete values are mode-specific (PR #348) | Implemented in code | Test registration, login and legacy account compatibility |
| Password recovery | No recovery control in current auth screen | Missing | Add secure recovery only when email/identity verification is supported |
| Logout | Stops presence, logs out, disconnects Matrix, clears local user and returns to auth | Implemented in code | Test failure and session invalidation on server |

## Home workspace

| Control / function | Current behavior | Status | Required work |
|---|---|---|---|
| Wallpaper picker | Selects image and opens crop editor | Implemented in code | Test image types, large files and Android picker |
| Crop drag / pinch zoom | Pointer-based positioning and pinch zoom | Implemented in code | Test touch gestures on real Android devices |
| Rotate left/right | Rotates preview and exported image | Implemented in code | Test portrait/landscape and repeated rotations |
| Zoom +/- | Changes crop zoom within bounds | Implemented in code | Keep |
| Reset | Resets zoom, rotation and offsets | Implemented in code | Keep |
| Cancel / Apply | Cancels or exports JPEG crop | Implemented in code | Test canvas failure and interrupted upload |
| Wallpaper persistence | Stores locally and can sync account wallpaper; server supports upload/delete/settings | Partial: upload/sync exist; delete API exists but no user-facing remove action is wired in view.js (the imported deleteWallpaper is unused) | Add an explicit remove wallpaper action with confirmation and verify local + account copies are cleared |
| App launcher pages/dots | Supports page switching and up to 10 pages, but built-in app grid is empty; only Home/Profile dock entries and optional external shortcuts can appear | Partial / low value as landing content | Do not add filler shortcuts; prioritize content discovery and keep launcher secondary or optional |
| Drag app icons | Long-press drag, page-edge movement, reorder and trash handling are implemented | Runtime check required | Test touch, mouse, drag cancellation and accessibility |
| Dock shortcuts | Dock catalog still defines Home, Messages, Search, Favorites and Profile, but default layout includes only Home and Profile | Implemented with legacy choices retained for existing saved layouts | Keep Home/Profile defaults; ensure old saved layouts do not re-expose deferred destinations without deliberate user action |
| Store app install | Saves Pinterest/ChatGPT shortcut locally and dispatches home-app-added event | Partial | Label accurately as external web shortcuts, not native app installation |
| Home content feed | No recommended works, new chapters, continue-reading cards or community feed is rendered; current screen renders wallpaper controls and app launcher only | Missing core value | Build data-backed Home feed: Continue reading (only when progress exists), new/updated published works, curated starter works, then selected community posts; provide honest empty/loading/error states |

## Reader

| Control / function | Current behavior | Status | Required work |
|---|---|---|---|
| Novels tab | Loads published novel catalog | Implemented in code | Add genre/status filters and sorting |
| Webtoons tab | Loads published webtoon catalog | Implemented in code | Add genre/status filters and sorting |
| My Library | Loads current user's saved published works | Implemented in code | Add categories/status and empty/loading/error tests |
| Catalog search | Filters currently loaded catalog cards by title, author and description in browser | Partial | Add server-side search/pagination; current API limit is 100 |
| Work card | Opens work detail | Implemented in code | Ensure missing cover/metadata states are clear |
| Work detail | Shows title, author, cover, description and chapter list | Implemented in code | Show genres, status, chapter count and last update |
| Description / Chapters tabs | Switches detail content | Implemented in code | Keep |
| Add/remove from library | Calls authenticated add/delete endpoints and updates button state | Implemented in code | Test unauthenticated, repeated click and deleted/unpublished work |
| Similar works | Shows up to four other works from the same category response; not relevance-ranked | Partial | Rename to “Other works” or implement actual similarity |
| Chapter list | Opens published chapter | Implemented in code | Test navigation and chapter order |
| Reader chapter list drawer | Opens list of chapters and indicates read/favorite status | Partial | Add previous/next controls and ensure status can be changed |
| Novel reading | Displays chapter text | Implemented in code | Add font size, line spacing and theme controls |
| Webtoon reading | Public chapter API returns ordered page image URLs | Implemented in code | Verify lazy loading, image failures, long-page performance and position restore |
| Reading progress | Reader toolbar exposes mark-read and favorite controls; PR #350 adds regression coverage. PR #351 adds per-user chapter scroll position, retrieval, validation and restore in the reader | Implemented in code; PRs #350 and #351 merged | Verify on a real Android device with long webtoon images and slow network; next expose Continue Reading on Home using the saved position |
| Studio entry | Available from Reader studio mode and settings creator action | Implemented in code | Keep one canonical entry; remove duplicate creator placeholder |
| Create work draft | Creates novel/webtoon draft; optional cover upload; upload failure leaves draft available | Implemented in code | Test upload interruption and retry |
| Edit work | Saves title and description | Implemented in code | Keep |
| Upload/replace cover | Uses Reader media upload endpoint | Implemented in code | Test file validation, size limit and cleanup |
| Create novel chapter | Saves title and text as draft | Implemented in code | Add autosave/unsaved-change warning later |
| Create webtoon chapter | Creates draft, uploads multiple pages sorted by filename and previews saved pages | Implemented in code | Test partial upload retry and duplicate prevention |
| Chapter preview | Loads saved draft content/pages before publishing | Implemented in code | Keep |
| Publish chapter | Calls publish endpoint; webtoon publishing disabled with zero pages | Implemented in code | Verify all publication preconditions server-side |
| Publish work | Disabled until cover and at least one published chapter exist | Implemented in code | Verify server-side preconditions and status transitions |
| Import project chapters 2–4 | Available only for project novel “Когда тьма пробуждается”; imports as drafts | Implemented in code | Keep as one-time migration helper; remove after content migration is complete |
| Delete chapter/work | Confirmation dialog then delete endpoint | Implemented in code | Keep confirmation; test media cleanup and recovery policy |
| Webtoon page add | Multi-file upload to current chapter | Implemented in code | Test partial upload and unsupported files |
| Move page up/down | Sends complete page ID order to backend | Implemented in code | Test first/last page and concurrent edits |
| Replace page | Uploads replacement for selected page | Implemented in code | Test orphan cleanup on rejected upload |
| Delete page | Confirmation; disabled when only one page remains | Implemented in code | Verify intended minimum-one-page rule |
| Page ownership | Server joins page→chapter→work and checks author ownership; PR #344 adds regression tests for foreign page list/add/replace/delete/reorder | Implemented + regression tests | Keep tests in CI |

## Communities

| Control / function | Current behavior | Status | Required work |
|---|---|---|---|
| All posts tab | Loads `/api/posts` and communities | Implemented in code | Add pagination; API currently returns latest 100 |
| Communities tab | Displays group cards | Partial | Add community detail page, rules, member list and management |
| Publish toggle | Opens/closes post composer | Implemented in code | Keep |
| Title/text fields | Accept up to 200/10,000 characters | Implemented in code | Add richer post composition only after basic reliability |
| Community selector | Publishes to general feed or selected community | Implemented in code | Verify membership/permission policy server-side |
| Publish | Authenticated POST; clears composer and reloads feed | Implemented in code | Test guest state, duplicate submit and server error |
| Retry | Retries failed feed load | Implemented in code | Keep |
| Open feed | Opens selected community feed | Partial | Verify correct slug filter and add actual community detail |
| First post CTA | Opens composer | Implemented in code | Keep |
| Edit own post | Opens inline edit form | Implemented in code | Keep; verify ownership checks |
| Save edit | PUTs title/text and refreshes feed | Implemented in code | Keep; test empty/long content |
| Cancel edit | Hides edit form | Implemented in code | Keep |
| Delete own post | DELETE after confirmation | Implemented in code | Keep; add moderation/admin policy |
| Join/leave | Membership endpoint and dynamic button label exist | Implemented in code | Test membership counts, repeat clicks and authorization |
| Support author | Disabled “скоро” button | Placeholder | Remove from visible UI until payments exist |
| Comments/replies/reactions | Not present in inspected community post UI/API | Missing | Core social follow-up; implement comments before expanding private messaging |
| Report/block/moderation | No complete user-facing moderation workflow confirmed | Missing | Required before open community launch |

## Profile and account settings

| Control / function | Current behavior | Status | Required work |
|---|---|---|---|
| Avatar button | Opens image selection/editor | Implemented in code | Test crop, upload failure and file limits |
| Avatar editor zoom/drag | Pointer drag and zoom slider; saves processed 512px JPEG | Implemented in code | Test touch/accessibility |
| Profile cover | Uploads JPEG/PNG/WebP up to 5 MB | Implemented in code | Add explicit replace/remove flow and test old file cleanup |
| “Оформление” | Opens customization modal | Partial | Keep only working features visible |
| Avatars tab | Shows “каталог скоро появится” | Placeholder | Hide tab or implement catalog |
| Frames tab | Shows “рамки скоро появятся” | Placeholder | Hide tab or implement catalog |
| Backgrounds tab | Allows selecting/uploading profile cover as background | Implemented in code | Rename clearly to “Обложка профиля”; avoid duplicate upload concepts |
| Settings button | Opens Settings route | Implemented in code | Keep |
| Info button | Opens informational modal with close/understood controls | Implemented in code | Verify all copy is current |
| Users button | Opens Users directory | Implemented in code | Keep as secondary |
| Profile editor | Edits display name, username and bio | Implemented in code | Verify validation, username uniqueness and refresh after save |
| Logout | Ends session and returns to auth | Implemented in code | Keep |
| Settings → Creator cabinet | Opens creator-choice dialog; real author studio is in Reader | Partial / duplicate | Replace with direct Reader Studio link; remove game-creation branch from public product |
| Settings → Edit profile | Opens profile editor | Implemented in code | Keep |
| Settings → Security | Password change dialog | Implemented in code | Raise minimum password length and test rate limiting |
| Settings → Privacy | Disabled “скоро” row | Placeholder | Implement privacy controls before public growth |
| Settings → Notifications | Disabled “скоро” row | Placeholder | Implement only when real notifications exist |
| Settings → Help | Disabled “скоро” row | Placeholder | Add support/help route before open launch |
| Settings → Matrix/E2EE | Separate Matrix account linking and unlinking | Partial / potentially misleading copy | Keep hidden until messaging decision; revise text so it does not imply public Rebunar DMs are launched |
| Settings → Statistics | Opens platform totals/history and user directory | Implemented in code | Restrict to owner/admin or remove public exposure; verify API authorization |

## Users directory and public profiles

| Control / function | Current behavior | Status | Required work |
|---|---|---|---|
| Search input | Searches username/display name with 250ms debounce | Implemented in code | Test Cyrillic, @prefix, empty query and race conditions |
| Clear search | Clears query and reloads page one | Implemented in code | Keep |
| Previous/next | Server pagination, 20 per page | Implemented in code | Keep; test boundaries |
| User card | Opens public profile on click or Enter/Space | Implemented in code | Keep; test accessibility |
| Online status | Displays online/participant label from API data | Runtime check required | Confirm presence accuracy and privacy setting |
| Public profile | Separate route and view exists | Runtime check required | Audit each field, follow action and privacy exposure separately |

## Messages — deferred, not deleted

The repository still contains a substantial direct-messaging implementation. It must not be treated as removed merely because the main navigation no longer links to it.

| Control / function | Current behavior in source | Status | Decision |
|---|---|---|---|
| Chat list and chat search | Chat list/history and user search API exist | Hidden / deferred | Do not expose before legal, moderation and retention review |
| Text send/reply | Send endpoint supports text and reply target | Hidden / deferred | Preserve data and backend; no public shortcut |
| Load older messages | Cursor pagination API and UI control exist | Hidden / deferred | Keep regression tests |
| Message selection | Reply, forward, delete selection toolbar | Hidden / deferred | Audit exact semantics before any future launch |
| Delete for me / everyone | Backend delete scope support exists | Hidden / deferred | Review retention and user expectations |
| Image upload/gallery/camera | Separate controllers and upload endpoints | Hidden / deferred | Review Android permissions and file validation |
| Audio/voice | Audio upload, recorder and voice-input controllers | Hidden / deferred | Defer |
| Video upload | Upload API exists | Hidden / deferred | Defer |
| Poll creation/voting | Poll creator and vote endpoints exist | Hidden / deferred | Defer |
| Reactions | Reaction controller and API exist | Hidden / deferred | Could later reuse a limited reaction model in public content |
| Contact picker | Android bridge inserts selected contact details into composer | Risk / privacy-sensitive | Do not enable by default; review/remove contacts permission and bridge if chat is not launched |
| Location sharing | Location-sharing controller exists | Risk / privacy-sensitive | Do not expose; location is not needed for core Rebunar |
| Self notes / favorite notes | Private self-message endpoints and image upload exist | Partial | Decide whether to replace with saved-items/notes feature |
| Hide chat | API hides chat for current user | Hidden / deferred | Verify it does not imply deletion for both parties |

## Favorites, Store and placeholder sections

| Control / function | Current behavior | Status | Decision |
|---|---|---|---|
| Favorites text area | Accepts a note in UI | Placeholder | Do not present as save feature |
| Attach image | Selects file and displays filename only; does not upload/save | Placeholder | Remove until persistent storage exists |
| Add link | Changes placeholder text only | Placeholder | Fold into saved links later |
| Add code | Changes placeholder text only | Placeholder | Fold into saved snippets only if real use case |
| Favorites Save | Reports that storage will be connected later; does not persist | **Broken promise / defect** | Hide route from dock; implement persistent saved items or retire screen |
| Store search | Filters two hardcoded external apps | Implemented in code | Deprioritize |
| Store categories | Filters Pinterest/ChatGPT into Ideas/Photo/AI | Partial | Categories are not meaningful for a two-item catalog |
| Store app detail | Shows static descriptions and official-site destination | Implemented in code | Label as external shortcuts |
| Install | Saves local shortcut; does not install native application | Partial | Rename to “Добавить ярлык” |
| Creators hub | Static future plan for comics/animation/music | Placeholder | Hide; Reader Studio is the actual creator tool |
| Game studio | Static future plan | Placeholder | Remove from public product roadmap for current launch |
| Search page | Static description and link to Users | Placeholder | Hide until cross-content search exists |
| Notifications page | Static description and link to Mail | Placeholder | Hide until event pipeline exists |
| Mail | Static future mailbox description | Placeholder | Defer indefinitely unless a concrete need appears |

## Backend and test coverage

| Domain | Source evidence | Audit conclusion | Next tests |
|---|---|---|---|
| Reader public API | Published-only work/chapter queries | Good baseline | Unpublished work/chapter access, media authorization |
| Reader library | Per-user list/add/remove, published works only | Good baseline | Cross-user isolation and deleted/unpublished behavior |
| Reader progress | Per-user progress rows; only published chapters accepted for writes | Partial | Cross-user isolation, progress update idempotency, actual UI persistence |
| Reader Studio | Author ownership filters on work/chapter/page operations | Good baseline | Full CRUD lifecycle and upload rollback |
| Communities | Authenticated create/edit/delete; owner checks on post edits/deletes | Partial | Membership authorization, pagination, moderation |
| Messages | Authenticated endpoints, media, pagination, polls and reactions | Sensitive / deferred | Full security and retention audit before launch |
| Profile media | Upload and cleanup tests exist | Partial | Size/MIME/path tests, old-file cleanup on every edit route |
| Security | CSRF, headers, rate limit and hashed client identifier tests exist | Good baseline, not complete | Password policy, session revocation, account recovery, abuse tests |
| Android | Manifest/security config test and CI emulator build | Partial | Real-device WebView, external intents, permissions and offline behavior |
| Frontend routes | Root/current entry route regression tests exist | Partial | Route-by-route browser smoke tests for all primary flows |

## Critical issues ordered by priority

### P0 — before public invitations

1. Remove Messages, Search and Favorites from the Home dock. The current dock still links to deferred routes even though the sidebar navigation was simplified.
2. Do not expose the Messages feature publicly. Keep implementation/data intact pending legal, moderation, security and retention review.
3. Replace the Home workspace-only landing with actual content discovery and “continue reading”.
4. Fix or hide Favorites: current “Save” action explicitly does not save anything.
5. Add basic moderation/reporting and clear community rules before opening user-generated communities broadly.
6. Review public Statistics access and ensure only authorized staff can view platform-level metrics if that is the intended policy.
7. Align password policy across UI and backend; the current registration screen allows a 4-character password.
8. Test registration end-to-end in production; previous manual report identified a white screen, so source presence is not enough.

### P1 — core product completeness

1. Finish Reader metadata and filters.
2. Add working reading progress controls and resume position.
3. Add comments/replies to works and community posts.
4. Finish community detail, membership and admin workflows.
5. Finish profile privacy controls and account recovery.
6. Verify all image upload/replace/delete failure paths.
7. Add pagination to feeds and public catalogs.

### P2 — later

1. Reader recommendations and author following.
2. Notification event pipeline and preferences.
3. Saved links/media/snippets if users demonstrate need.
4. Store/monetization and creator support payments.
5. Optional private messaging only after separate approval and compliance review.

## Manual production verification still required

The following cannot be certified from source code or CI alone:

- Registration and login on the actual production domain.
- Home wallpaper picker and layout gestures on a physical Android phone.
- Current production contents of Home, Reader and Communities.
- Novel chapter navigation and progress restoration.
- Webtoon image loading on slow mobile internet.
- Profile avatar/cover update and cross-session persistence.
- Community create/edit/delete/join/leave in two separate user accounts.
- Public user profile and online status privacy.
- Android external links, back navigation, file picker and WebView session persistence.
- Root legacy route `/` versus current app route `/new`. The root `index.html` is a separate legacy application and has not been exhaustively button-audited here.

## Recommended implementation order after this audit

1. P0 navigation correction (remove dock links to deferred features; do not delete their routes/data).
2. Fix authentication and production registration white-screen report.
3. Home discovery feed.
4. Reader end-to-end quality: metadata, reader controls, progress and author workflow.
5. Communities: detail, comments, moderation and permissions.
6. Profile privacy and account lifecycle.
7. Small closed test with 5–10 people; collect observed failures before adding more features.

## Important limitation

This audit is a code-and-route inventory, not a claim that every control has been clicked in a live browser. Items marked “runtime check required” must be verified against the deployed site and Android APK before being called working. The root legacy frontend is a separate audit task because it still serves a different route and contains a large independent UI.


---

## Follow-up audit: legacy root app, Android shell and repository backlog

Reviewed after the main audit was merged. Current main revision at the start of this follow-up: `b4da7a8ffc454789a118440c5dd0564d38912e94`.

### Separate root application (`/`) — not the canonical `/new` application

The repository still contains a second, legacy interface in root `index.html`, with separate scripts/styles (`rebunar-home.js`, `rebunar.css`, `rebunar-blood.css`). It is not the Vite app loaded by the current Android APK. It has its own controls and behavior and should not be confused with the audited canonical product.

| Legacy control | Source behavior | Status / decision |
|---|---|---|
| “Подробнее” | Shows a static alert that the catalog is being populated | Placeholder; do not present as a real catalog action |
| Legacy “Опубликовать” | Calls `publishPost()` | Runtime check required; inspect implementation and server response |
| Demo community “Открыть” buttons | Show a demo alert | Placeholder; replace with real community route or retire |
| “Изменить профиль” / “Сохранить” | Calls legacy profile edit/save functions | Runtime check required; do not assume same data model as /new |
| “Выйти” / “Войти” / “Зарегистрироваться” | Calls legacy auth functions | Runtime check required; test against current server session |
| Avatar editor “Отмена” / “Сохранить” | Closes or applies avatar crop | Runtime check required |
| Sidebar “Главная” | Calls legacy `showScreen('Главная')` | Legacy navigation |
| Sidebar “Игры” | Calls legacy `showScreen('Игры')` | Out of current product scope; remove from public roadmap |
| Sidebar “Сообщества” | Calls legacy community screen | Duplicate surface; consolidate with /new |
| Sidebar “Посты” | Button has no inline handler in inspected markup | Potential dead control; inspect delegated listeners |
| Sidebar “Профиль” | Calls legacy profile screen | Duplicate surface; consolidate with /new |
| “ПРИСОЕДИНИТЬСЯ” | No inline handler in inspected markup | Potential dead control; inspect delegated listeners |
| Second “Опубликовать” | Calls `sbPublishPost()` | Runtime check required |
| “Редактировать профиль” / “Выйти” | Calls legacy profile/logout handlers | Duplicate surface; consolidate |
| Community/message switch | “Сообщества” renders community view; “Сообщения” calls legacy message screen | Do not expose private messages until separate product/legal/security review |
| Community back buttons | No inline handler in inspected markup | Potential delegated behavior; verify |
| New-chat “+”, close “×”, return “←”, cancel “✕”, add “+”, send “➤” | Legacy message composer controls | Deferred with messages; do not enable by default |
| Delete note “✕” | Uses `data-delete-note` for delegated deletion | Runtime check required |

The root legacy file contains 92 KB of markup and inline styling. A simple regex inventory cannot prove whether controls without inline handlers are dead: delegated event listeners may implement them. Do not delete the file or redirect `/` until its deployment role, routes and data dependencies are mapped. Treat `/new` as canonical only after verifying the production routing configuration.

### Android APK permissions and native bridges

| Permission / bridge | Purpose found in source | Decision |
|---|---|---|
| INTERNET | Required for server/API access | Required |
| RECORD_AUDIO | WebView audio capture / voice recording | Keep only if voice features are intentionally enabled; otherwise remove after confirming no active feature depends on it |
| CAMERA | WebView video/camera capture and file picker capture flow | Keep only if camera capture is part of approved product scope |
| READ_MEDIA_IMAGES / READ_MEDIA_VISUAL_USER_SELECTED / legacy READ_EXTERNAL_STORAGE | Native recent-photo gallery bridge | Defer if messages/media gallery are not launched; use Android system photo picker where possible |
| REQUEST_INSTALL_PACKAGES | User-confirmed signed APK updater | Keep only while in-app updates are supported; user must confirm Android install prompt |
| AndroidBrowser | Opens links in separate internal browser; only while trusted app route loaded | Keep; test URL validation and tab isolation |
| AndroidContacts | Opens Android contact picker | Remove/disable from user-facing app unless a clear, consent-based use case remains; contacts are not required for Reader/Communities |
| AndroidMediaGallery | Reads recent photos after permission check | Defer until a user-facing upload feature requires it |
| Main WebView | Bundles frontend assets locally but API calls remain HTTPS to PythonAnywhere | Online-only; test API outage, stale assets, cookie/session behavior and recovery |
| Secondary browser WebView | Separate cookie context; no native bridges per README | Test login/cookie expectations and external link handling |

Security protections verified in source/tests include: trusted-origin checks for native bridges, HTTPS-only app route, third-party cookies disabled in both WebViews, file access disabled, SSL errors cancelled, backup disabled, cleartext disabled, and updater signature/package verification. These controls do not replace physical-device testing or a full WebView threat review.

### Old open pull requests — backlog triage, not approved work

The repository currently has numerous old open PRs. Their existence does not mean their code is in `main` or should be merged. Several conflict with the current product decision:

- Chat UI PRs (#191, #189, #173): defer; do not merge while private messaging is out of scope.
- Game/Unity/Godot prototype PRs (#240, #238, #88): defer/close after checking for any reusable non-game code.
- Old home dock cleanup PR #165: the patch removes the five default shortcuts and hides the dock, but GitHub currently reports it as not mergeable. Do not merge this stale branch; reimplement only the intended, reviewed behavior on a fresh branch after validating saved home-layout migration.
- Android emulator/diagnostics PRs (#153, #152): inspect whether their checks are already superseded by current CI before deciding.
- Other legacy PRs (#143, #89, #44, #40, #34, #33, #32, #14, #10, #9, #8): require individual changed-file and base-branch review; do not bulk merge.

### Additional P0/P1 follow-up findings

1. The Home dock cleanup is not present in current `main`; old PR #165 is not mergeable. The approved fix needs a new, small PR and a migration-safe treatment of previously saved dock entries.
2. There are two separate app surfaces (`/` and `/new`). Confirm which route PythonAnywhere serves by default and prevent users landing on the legacy screen unexpectedly.
3. Android permissions for microphone, camera, media and contacts are broader than the core Reader/Communities product requires. Remove only after tracing every remaining feature dependency and updating Android tests/docs.
4. The APK bundles the frontend but calls the live backend. An internet/API outage can therefore leave a locally loaded interface unable to complete actions. Add explicit offline/API-unavailable states and retry paths.
5. The current CI includes Reader, Community, Security, Message pagination, Profile media cleanup and frontend route tests. It does not yet demonstrate complete end-to-end coverage of every visible button or real-device behavior.



---

## Audit change log — post-audit fixes on 2026-12-19

The following source changes were merged into `main` after the initial button audit:

| PR | Main commit | Change | Verification |
|---|---|---|---|
| #346 | `b4da7a8ffc454789a118440c5dd0564d38912e94` | Extended audit to legacy root UI, Android permissions/native bridges and stale PR backlog | PR checks passed; main build passed |
| #347 | `793585cb197e2f0a4665bb6f3231f854e88e831c` | Default Home dock now exposes only Home and Profile; deferred shortcuts are not restored from old saved layouts | PR checks passed; main workflows triggered |
| #348 | `4fb0ff05d2f0e60a008430ef8dfb127111068a9e` | Auth password field now matches server minimum/maximum and uses correct autocomplete by mode | Frontend build and Android emulator PR checks passed; main workflows triggered |

Post-merge main workflows for `4fb0ff05d2f0e60a008430ef8dfb127111068a9e` completed successfully (frontend and Android emulator workflows).

### Next execution order

1. Confirm post-merge main frontend and Android workflows complete successfully.
2. Run a focused auth flow verification, especially the previously reported blank registration screen on the live site.
3. Audit and test Home dock saved-layout migration on an existing account/device.
4. Implement Home discovery in small, testable slices: continue reading first, then new/updated works, then selected community posts. Avoid a generic AI-generated feed.
5. Complete Reader progress verification; the read/favorite controls already exist, so focus next on position restore and a reliable Continue Reading entry point.
6. Implement basic report/block/moderation before opening Communities to a broad audience.
7. Keep deferred routes and user data intact while hiding incomplete destinations.

## Home discovery follow-up (2026-12-19)

The current Home implementation is still a personal workspace, not a platform landing page. renderHomeScreen renders a wallpaper surface and the app launcher. The built-in app list is empty, and there is no content request or render path for Reader works, reading progress, or community posts. The app launcher can still display external shortcuts previously added by the user; these are not Rebunar content.

### Decisions before implementation

1. Keep wallpaper customization, but make it secondary to content. A user should see useful content without configuring the screen.
2. First content block: **Continue reading**, sourced from the authenticated user's saved Reader progress and library. Do not invent a card if the user has no reading history.
3. Second block: **Recently published / updated** published works, linking to the existing Reader work detail route. Until editorial curation exists, label this honestly as new works rather than recommended.
4. Third block: a small curated starter shelf, only when actual works are published and selected; no fake/demo cards.
5. Community posts come after Reader content and should be a compact preview linking to Communities.
6. Guests should receive a useful public view (new published works and community posts) and a clear sign-in action for personal Continue Reading.
7. Every section needs loading, empty, and retryable error states. A failed endpoint must not blank the whole Home screen.
8. Mobile-first: cards should be readable in a two-column or horizontal layout, with no heavy autoplay or large image preloads. Respect reduced data and memory constraints.

### Existing API capabilities and gaps

- GET /api/reader/works returns up to 100 published works, optionally filtered by novel/webtoon category.
- GET /api/reader/library returns the signed-in user's saved published works.
- GET /api/reader/works/<work_id>/progress returns per-user chapter flags and saved scroll positions.
- GET /api/posts returns the latest 100 posts, optionally filtered by community.
- There is no single Home aggregation endpoint and no explicit recently-updated sort in the inspected public works endpoint (it currently sorts by publication/creation time).
- The progress endpoint is work-scoped, so a Continue Reading block needs a bounded way to resolve recent progress to published work/chapter metadata. Do not issue one request per card or scan all works on every Home load; design a compact server endpoint or bounded query first.

### Next implementation sequence

1. Add and test a compact authenticated Home summary endpoint returning only the user's most recent reading items, with public work/chapter metadata and saved position; no private draft data.
2. Add a public discovery endpoint or reuse the existing public works/posts endpoints with clear limits and stable ordering.
3. Render Home sections independently with loading/empty/error states and safe links to Reader/Communities.
4. Add a visible wallpaper reset action; server delete already exists but the current Home view does not wire a user-facing action.
5. Add API and frontend tests for guest behavior, account isolation, missing/deleted/unpublished works, empty content, network failure and small-screen rendering.
6. Only after these are stable, decide whether to retain the app launcher as a secondary customization panel.