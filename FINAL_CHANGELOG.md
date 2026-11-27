# Grand final: change log (local only, nothing committed)

The team reviews this before anything gets committed. See `.claude/skills/final-guard/SKILL.md` for the rules.

## Security: path traversal in the SPA catch-all
- **Files:** backend/main.py
- **Why:** `/{full_path}` and `/admin/{full_path}` served `FRONTEND_DIR / full_path` without confining it to that folder, so `/../../.env` or `//etc/passwd` could read any file on the server.
- **Change:** new `_safe_static_path(base, rel)` resolves the path and only serves files inside `base`; all three file lookups use it. Lifespan migrations were not touched.
- **Checked:** `python -m py_compile` passes. Not yet tested with curl on a running server.
- **Owner:** Claude (Diyorbek's session)

## Security: legacy passwordless teacher login and registration
- **Files:** backend/api/auth.py
- **Why:** `POST /api/auth/login` issued a JWT for any teacher username without checking the password, and `/api/auth/register` created teachers with no password. No routed page uses them (only the unrouted `pages/Login.jsx` does).
- **Change:** `/register` now returns 410 Gone. `/login` now requires `password_hash` and checks it with `pwd_context.verify`, using a case-insensitive username match.
- **Checked:** py_compile passes. Not tested live.
- **Owner:** Claude

## Data integrity: score edit bounds
- **Files:** backend/api/submissions.py
- **Why:** `PATCH /api/submissions/{id}/score` accepted any number (for example -500 or 1000).
- **Change:** `ScoreUpdate.score = Field(ge=0, le=100)`. The endpoint still has no auth; that's part of the identity work below.
- **Checked:** py_compile passes.
- **Owner:** Claude

## Security: unapproved directors could read school data
- **Files:** backend/api/director.py
- **Why:** `_get_director` didn't check `is_approved`, so an unapproved director could read the roster through `/api/director/*`.
- **Change:** it returns 403 when `not director.is_approved`. Telegram-registered directors default to `is_approved=True` (model default), so they are not locked out.
- **Checked:** py_compile passes.
- **Owner:** Claude

## Virtual laboratoriya: lab assignments in teacher and student dashboards
- **Files:** frontend/src/pages/teacher/TeacherDashboard.jsx, frontend/src/pages/student/StudentHome.jsx
- **Why:** The lab backend (`lab_experiment` on assignments, `/api/lab/*`) had no UI for teachers to assign experiments or for students to open them from their assignment list.
- **Change:** Teacher: new-assignment form has an "Oddiy topshiriq / Virtual laboratoriya" toggle; lab mode shows an experiment select (from `lab/engine/experiments.js`, grouped Kimyo/Fizika), locks the subject to "Kimyo"/"Fizika", prefills the title, hides the image upload and sends `lab_experiment`. Lab assignments get a "🧪 Laboratoriya" badge; their detail view loads `/api/lab/assignment/{id}/results` (name, sinf, best baho, xato, m:ss, urinishlar, last date; empty state "Hali hech kim bajarmagan"). New "Virtual laboratoriya" entry button → `/lab`. Student: "Virtual laboratoriya" entry card → `/lab`; lab assignments show "Laboratoriyada bajarish" (→ `/lab/<slug>?assignment=<id>`) instead of the camera flow, with done status and best baho from `/api/lab/attempts/student`. Normal assignments unchanged.
- **Checked:** `cd frontend && npm run build` passes (only the existing chunk-size warning). Not tested in the browser.
- **Owner:** Claude (agent)

## Virtual laboratoriya: 3D hand-controlled lab (new feature, P1)
- **Files:** backend/models/lab.py (new), backend/api/lab.py (new), backend/api/router.py, backend/models/assignment.py, backend/api/assignments.py, backend/main.py (lifespan: `import backend.models.lab` + `ALTER TABLE assignments ADD COLUMN IF NOT EXISTS lab_experiment`), frontend/src/lab/** (new), frontend/src/pages/lab/LabHome.jsx + LabRun.jsx (new), frontend/src/App.jsx (lazy `/lab`, `/lab/:slug` routes, `RoleGuardAny` for student/teacher/parent_student), frontend/package.json (+ `@mediapipe/tasks-vision@0.10.14`, `@react-three/postprocessing@2.16.6`, `postprocessing@6.36.4`), frontend/vite.config.js (SW CacheFirst for `/mediapipe/*`), frontend/scripts/copy-mediapipe.mjs + `predev`/`prebuild` hooks, frontend/public/mediapipe/models/ (official Google hand + face models, ~8 MB), .gitignore (`frontend/public/mediapipe/wasm/`).
- **Why:** Owner asked for a virtual lab like the reference video (chemics_ai_lab.mp4): webcam hand tracking, grab and pour reagents, real reactions, AI teacher feedback, teacher assigns, student result goes to the teacher. It also has to work "anytime anywhere" (offline, and with no camera).
- **Change:**
  - **Experiments:** 4 chemistry (Cu(OH)₂ + heating to CuO, phenolphthalein, neutralization, Zn + HCl), 2 physics (Ohm's law, pendulum), plus a free lab with 16 reagents.
  - **Chemistry engine** (`lab/engine/chemistry.js`): stoichiometry, pH, indicators, precipitates (Cu(OH)₂, Fe(OH)₃, AgCl, CuO), H₂/CO₂ gas, heating.
  - **Scene:** procedural (no GLB): physical glass, liquids with exact ml→height, particles, bubbles, steam, a pour stream, 3D hands built from MediaPipe landmarks.
  - **Graphics:** postprocessing (N8AO, bloom, SMAA, ACES) with quality tiers High/Medium/Low.
  - **Controls:** hand pinch with hysteresis, head-turn look via the face detector, and a mouse/touch fallback.
  - **Session and scoring:** steps, mistakes and score (5 minus mistakes, minimum 2), an AI teacher that gives rule-based Uzbek messages offline, and a result modal.
  - **Results:** `POST /api/lab/attempts`, idempotent via `client_id`, with an offline outbox in localStorage. The teacher sees results at `/api/lab/assignment/{id}/results`.
  - **Uzbek text:** wording reviewed with the `uz-ui-text` rules (topshiriq, uyacha, Mis(II) sulfat, decimal comma, pendulum angle unified at 15°).
- **Checked:**
  - Chemistry engine numeric test (esbuild + node): precipitates, pH jump at equivalence, CO₂, AgCl, Fe(OH)₃, methyl orange and CuO on heating behave correctly.
  - `python -m py_compile` passes on all changed backend files. `GET /api/lab/experiments` returns 200 on the local server.
  - Backend tested end to end on a throwaway Postgres cluster (trust auth, port 5433, deleted afterwards), with uvicorn :8002 and the env override:
    - Teacher and student registered through `/api/auth/browser-register`.
    - A lab assignment saves `lab_experiment`; an unknown slug falls back to a normal assignment. Both the teacher and the student list show it.
    - `POST /api/lab/attempts`: created, then "exists" on a duplicate `client_id`, and `finished_at` is kept.
    - Error cases: bad slug 400, teacher posting as a student 404, bad assignment id 400.
    - Teacher results 200 with best/latest/attempts. A student calling the results endpoint gets 403. Student attempts list 200.
  - The real local DB still rejects the `.env` password, so the regular :8000 server can't use DB endpoints. That's an environment issue, not a code issue.
  - `npm run build` passes. The lab is a separate lazy chunk (~257 KB gzip) and it's precached.
  - Headless Chrome (SwiftShader, no camera, mouse only): the chemistry flow works end to end.
    - Reagent picker → pour CuSO₄ → add NaOH → blue Cu(OH)₂ pile → overfill warning counted as a mistake → drag the flask onto the hot plate → heater on, temperature rising.
    - The CuO step wasn't reached in the slow headless run.
  - Bugs found and fixed during testing: the held bottle flew toward the camera (mouse xz now uses the bench plane), tall objects were hard to pick with the mouse (screen-space picking), the pour was too fast (now 2.5→10 ml/s), and bottles sat under the steps panel.
  - Real webcam hand tracking hasn't been tested (headless has no camera). Test it on a laptop with a webcam before the demo.
- **Owner:** Claude


## Virtual laboratoriya: realistic 3D hands and smoother tracking (P1)
- **Files:** frontend/src/lab/scene/Hands.jsx (rewritten), frontend/src/lab/input/visionTracker.js, frontend/src/lab/scene/systems.jsx (HandInput), frontend/src/lab/input/store.js, frontend/src/pages/lab/LabRun.jsx, frontend/src/lab/ui/Hud.jsx
- **Why:** Owner tested with a real webcam. The hand was visible but didn't look human: fingers fanned out, it was stretched sideways, it looked like balls and sticks, and it jittered at about 11 fps.
- **Change:**
  - **Aspect correction (root cause of the stretch):** MediaPipe x/y are normalized per axis, so x is now multiplied by the video aspect.
  - **Hand scale:** taken from palm length (wrist to middle MCP), so the hand no longer shrinks when making a fist.
  - **One-Euro filter** on all 21 landmarks per hand, plus render-time interpolation between tracking frames.
  - **First-person mapping:** the hand reaches over the bench, palm down, and we see the back of the hand. Raising or lowering the hand in the frame moves it forward or back on the table (`table` mode). The pendulum keeps `vertical` mode.
  - **New organic hand mesh:**
    - Fingers are tapered, slightly flattened Catmull-Rom tubes with rounded tips.
    - The palm is a thick lens with rounded edges and a thenar bulge.
    - Knuckle bumps, wrist, forearm and a glove cuff. It casts shadows.
  - **Hand style toggle** «Qo'l: qo'lqop / teri» (nitrile glove or skin).
  - **Bench marker** under the pinch point.
  - **Tracker mode** (GPU/CPU) shown next to the fps.
- **Checked:**
  - `npm run build` passes.
  - Headless Chrome with synthetic right-hand landmarks: the open and pinch poses render as a believable gloved hand entering from the bottom, with a shadow on the bench.
  - The real webcam check of the new hand is pending: the owner needs to re-test at http://localhost:8010 after Ctrl+Shift+R.
- **Owner:** Claude


## Virtual laboratoriya: anatomical hand model, head-turn fix, board texture bug (P1)
- **Files:** frontend/src/lab/scene/Hands.jsx (rewritten again), frontend/src/lab/scene/systems.jsx (CameraRig), frontend/src/lab/scene/textures.js (`skinTextures`), frontend/src/lab/scene/Room.jsx (board position), frontend/src/lab/scene/LabCanvas.jsx (dev-only `__lab.scene`), frontend/src/pages/lab/LabRun.jsx (`board.texture`, skin by default), frontend/src/pages/lab/LabHome.jsx, frontend/src/lab/engine/offline.js, frontend/vite.config.js, frontend/src/lab/input/store.js, frontend/public/lab-hands/{left,right}.glb (new, ~94 KB each)
- **Why:** Owner re-tested with a webcam. 1) Turning the head right turned the view left, and vice versa. 2) The procedural hand still looked like a cartoon; they asked for a real human hand.
- **Change:**
  - **Head turn:** the yaw sign is flipped. Turning right moves the nose left in the unmirrored frame, so the view now turns right.
  - **Hand model:** the hand is the WebXR "generic-hand" skinned model (immersive-web/webxr-input-profiles, MIT, v1.0.19 left/right GLB from the npm package via jsDelivr; uncompressed, no Draco, works offline).
    - All 25 bones are driven from the 21 MediaPipe landmarks: position plus orientation per bone (WebXR convention: −Z toward the tip, +Y dorsal; the thumb has its own roll; metacarpals are interpolated).
    - The left/right model is picked from MediaPipe handedness (the unmirrored frame labels the real right hand "Left").
  - **Skin:** realistic skin material with procedural pore/wrinkle normal map and colour variation.
  - **Arm:** tapered forearm and a white lab-coat sleeve with a rim.
  - **Toggle and offline:** skin is the default, glove stays available. The hand GLBs are added to the SW CacheFirst rule and the offline-prep list.
  - **Bug found in QA (present from the start):** the chalkboard material got the `BoardTexture` wrapper instead of `.texture`. That caused a shader compile error ("uvundefined") whenever the board came into view. It's fixed, and the board moved to the back wall.
- **Checked:**
  - Headless Chrome QA with synthetic landmarks: right hand open/pinch/fist and both hands render as human hands in lab-coat sleeves with correct chirality (thumbs inward), shadows on the bench.
  - Head turn: face yaw −0.4 (head right) gives camera dirX +0.50 (view right); +0.4 gives −0.46 (view left).
  - The scene-wide material scan finds no invalid texture slots, and there are 0 console errors after the fix.
  - `npm run build` passes, and the demo server on :8010 serves the new build and the GLBs.
  - Real webcam re-test by the owner is still pending.
- **Owner:** Claude


## Demo: one-tap login without registration (P0 for the demo)
- **Files:** backend/api/demo.py (new), backend/api/router.py, backend/config.py (`DEMO_MODE`, default True), frontend/src/components/DemoLogin.jsx (new), frontend/src/pages/RoleSelect.jsx, frontend/src/pages/browser/BrowserLogin.jsx
- **Why:** Owner: registration (name, password, school, location, phone) takes too long during the hackathon demo. Analysis showed only 2 users managed to register on the new server in 3 days.
- **Change:**
  - **Endpoint:** `POST /api/demo/login {role, telegram_id?, name?}`.
    - Browser: a shared demo account per role (synthetic negative telegram_id −900001…−900004).
    - Telegram: a personal demo account per Telegram user, named from Telegram. A Telegram parent also gets a personal demo child.
  - **Demo school:** all demo users share one school ("1-sonli umumta'lim maktabi (demo)", grade 8-A). They're auto-approved (including the director). The demo student is linked to the demo parent, and the demo teacher's 2 lab assignments (Cu(OH)₂ and Ohm's law) are seeded idempotently.
  - **UI:** "Demo: tez kirish" block with 4 role buttons on RoleSelect (Telegram mini app) and on /login (browser). It clears old role keys (keeps `lab*` prefs and the outbox) and saves via `saveSession`.
  - **Old flow:** normal registration and login stay available below the demo block.
  - **Turning it off:** `DEMO_MODE=0` disables the endpoint (403).
- **Checked:**
  - API on a throwaway DB (:8010): all 4 browser roles → 200; repeat login returns the same account; bad role → 400.
  - The demo student sees both lab assignments, parent child-data is linked, and the director stats show the demo school (1 teacher, 3 students, 2 parents).
  - The Telegram path works with a name that has `_`/`*`, and the student+parent roles are created.
  - Headless Chrome (mobile 420px): /login → each demo button lands on /student, /teacher, /parent, /director with no page errors. `npm run build` passes, `py_compile` passes.
- **Not done (needs the owner):**
  - **Not deployed** (final-guard), so live Telegram users still see the old flow.
  - The bot's /start consent+phone flow (`backend/bot/**`, owned by the other session) is unchanged. Users can skip it via the chat "Open" menu button.
  - I couldn't notify the other session (its inbox was gone).
- **Owner:** Claude

---

# Open items the team needs to decide (not started)
- **Identity model.** Many endpoints trust `telegram_id`/`user_id` sent by the client, and browser accounts get sequential negative IDs. The proper fix is to verify the Telegram WebApp `initData` HMAC on the server, issue a JWT for every role, and use `Depends(get_current_user)` everywhere. This touches most routers and the frontend, so it's a team decision.
- **Rate limits on Gemini endpoints** (`/api/check/homework`, `/api/chat/message`, `/api/analysis/career-prediction`). Anyone can use up the daily key quota.
- **Eager-loading chain** (`User.submissions` → `Submission.assignment` → `Assignment.submissions`, all `selectin`). It pulls base64 images on every user lookup and slows dashboards down.
- **Lifespan migrations** run in one transaction with `except: pass`, so one failure silently rolls back all of them. The WIP lab session also edits this area.
- **frontend/dist is tracked in git.** Any `npm run build` changes tracked files. It was rebuilt at 10:57 on 2026-11-27 with lab chunks, probably by the parallel lab session.
- **The local Gemini key in .env is invalid** ("API key not valid"), so AI checks can't be tested locally until a working key is added.

---

# Backend agent (Diyorbek's session)

## Teacher dashboard showed 0 checks (subject letter case)
- **Files:** backend/services/analytics.py, backend/api/analysis.py, backend/api/users.py
- **Why:** submissions store `matematika`, the dashboard sends `Matematika`, and the comparison was case-sensitive.
- **Change:** new helper `subject_eq()` compares with `func.lower(col) == subject.lower()`, used in every subject filter.
- **Checked:** on a throwaway Postgres, `stats-all?subject=Matematika` returned the lowercase rows.
- **Owner:** Backend agent

## Broke the eager-loading chain (User → submissions → assignment → submissions …)
- **Files:** backend/models/user.py, backend/models/submission.py
- **Change:** `User.submissions`, `Submission.conversations` and `Submission.assignment` changed to `lazy="select"`. `game_profile` stays `selectin`.
- **Also:** the lab session changed `Assignment.submissions` (models/assignment.py) to `lazy="select"` and confirmed by grep that nothing reads `.submissions`. The chain is now fully broken.
- **Checked:** `select(User)` now runs 2 queries. The assignments, director and lab results endpoints return 200 with no MissingGreenlet.
- **Owner:** Backend agent

## N+1 queries removed: /api/users/students, /api/analysis/classroom-risks, /api/admin/users
- **Change:** one GROUP BY query each. Response shapes unchanged.
- **Owner:** Backend agent

## Images no longer included in list endpoints
- **Change:** `defer(Submission.image_url)` on the list and analysis queries. `/api/users/student/{tg}/submissions` gains `has_image` and `include_images` (default true). New `GET /api/users/submission/{id}/image`.
- **Owner:** Backend agent

## Parent flow: 2+ children, search and link-parent
- **Change:** `/child-data` adds `children[]`, `selected_child_id` and `?child_id=`. Search and link use an exact case-insensitive match (no `%`/`_` wildcards). Duplicate usernames return 409 with an Uzbek message. link-parent accepts an optional `child_id`.
- **Owner:** Backend agent

## Admin: deleting a user failed on FKs; admin token hardened
- **Files:** backend/api/admin.py
- **Change:** `_delete_user_cascade` deletes child rows in order. Without `ADMIN_PASSWORD`/`ADMIN_SECRET`, requests get 403. Comparisons use `hmac.compare_digest`.
- **Owner:** Backend agent

## classroom-risks showed students from every school
- **Change:** takes the teacher's `telegram_id` (or `maktab`). Without either it returns empty lists. **The frontend must send `telegram_id`** (TeacherDashboard and TeacherProfile, handed to the frontend agent).
- **Owner:** Backend agent

## bcrypt off the event loop; UUID params return 422; prod hardening
- **Files:** backend/api/auth.py, admin.py, classrooms.py, users.py, backend/main.py (FastAPI constructor + CORS only)
- **Change:** bcrypt runs in `asyncio.to_thread`. Malformed UUIDs return 422 instead of 500. `/docs` is off when `APP_ENV=production`. CORS stays `*` but with `allow_credentials=False`.
- **Checked:** every item above was tested with curl on a throwaway Postgres (port 5433, in the scratchpad), not on the real DB.
- **Owner:** Backend agent

## Note: local Postgres rejects the password in .env
- The local `localhost:5432` database returns "password authentication failed" for the `.env` credentials, so DB endpoints on a local server return 500. Fix the password in `.env` or in Postgres before testing locally.

---

# Bot agent (Diyorbek's session)

## Bot: HTML messages, splitting long text, plain-text retry
- **Files:** backend/bot/utils.py (new), handlers/submit.py, messages.py, start.py, stats.py, parent.py, register.py
- **Why:** unescaped AI text in Markdown, or text over 4096 characters, turned a successful check into "Xatolik yuz berdi".
- **Change:** helpers `esc()`, `split_message()` (3900 limit, UTF-16 aware) and `send_html()` (on BadRequest, resend as plain text). Every template is HTML now, and every dynamic field is escaped.
- **Owner:** Bot agent

## Bot: parent+student accounts, concurrent updates, DB session
- **Change:** `get_user_by_tg()` picks the row by role (no MultipleResultsFound). `.concurrent_updates(True)`. No DB session stays open during the Gemini call.
- **Owner:** Bot agent

## Bot: dead-end commands
- **Change:** `/tushundim` and `/help` work. Images sent as files are graded. Unknown commands and free text get a hint. Mentions of /premium, /dashboard and /newclass were removed.
- **Owner:** Bot agent

## Bot: "Tushuntir" sends a new message
- **Change:** the original result message and its buttons stay as they are. The explanation arrives in escaped, split HTML. Buttons whose callback_data would pass 64 bytes are skipped.
- **Owner:** Bot agent

## Bot: light preprocessing, honest wait time, progress status
- **Change:** `process_light` runs in `asyncio.to_thread`. The text says "15-30 soniya" with a TYPING status, and after 8 s it switches to "Masalalar tekshirilmoqda…".
- **Owner:** Bot agent

## Bot: partial credit, low confidence, parent notification
- **Change:** ½-point problems are shown, plus "Yozuv biroz noaniq — o'qituvchingiz tasdiqlasin". notify_parent uses HTML and skips browser parents (negative ID).
- **Owner:** Bot agent

## Bot: small fixes
- **Change:** chat history is actually saved (new list object). AI errors don't count against the limit. Registration doesn't create a duplicate row. "Streak"/"Level" are now in Uzbek.
- **Checked (all bot entries):** py_compile, plus offline tests in the scratchpad (34/34 formatting, 27/27 flows with fake Telegram, DB and Gemini). Not tested on the real Telegram API or Postgres. Production pins PTB 20.7, local has 22.7; only APIs that exist in 20.7 were used.
- **Open items:** the registration ConversationHandler grabs any message containing "O'quvchi"; the daily limit can be bypassed by an album or concurrent sends; edited commands break handlers that read `update.message`. Is @tekshirai_support a real account (it was removed from /help)?

## Gamification: new badges weren't saved
- **Files:** backend/services/gamification.py
- **Why:** `profile.badges` was appended in place and reassigned as the same object, so SQLAlchemy never saw the change on the JSON column.
- **Change:** use a new list, `list(profile.badges or [])`.
- **Checked:** py_compile passes.
- **Owner:** Claude

---

# AI-pipeline agent (Diyorbek's session)

## Score recomputed on the server
- **Files:** backend/services/gemini_service.py
- **Why:** the model's own counts and percentage could contradict the problem list; ½ points weren't counted.
- **Change:** `_normalize_result()` clamps each score to {0, 0.5, 1}, sets `is_correct = (score == 1)`, makes the counts integers, computes `score_percentage = points/total*100`, renumbers problems 1..n (keeping the original as `label`) and adds `partial_count`. Zero gradable problems is treated as `ocr_error`.
- **Owner:** AI-pipeline agent

## Prompt hardening, JSON mode, temperature 0
- **Change:** the model solves each problem itself before comparing. There's a guard against instructions written on the page and a `not_homework` case. Unclear digits get `reading_confidence: "low"` instead of automatic credit. Sent as `system_instruction` with `response_mime_type="application/json"` and `temperature=0`. `ocr_text` is capped at 300 characters. The "o'quvchi foydasiga" note from subject_prompts.py is stripped at runtime.
- **Not tested:** grading quality on real photos (the local key is invalid). **Run the `ai-eval` skill with a valid key.**
- **Owner:** AI-pipeline agent

## Bounded retries, finish_reason, model fallback
- **Change:** one `_generate()` loop with at most 3 attempts and deadlines (check 50s, chat/explain 45s, career 40s), `asyncio.to_thread` + `wait_for`, and `request_options={"timeout", "retry": None}`. It retries only on 429, 5xx, timeouts, MAX_TOKENS/empty replies and broken JSON. If a 429 or overload caused the retry, the last attempt uses `gemini-2.5-flash-lite`. The recursion in explain and career is gone.
- **Owner:** AI-pipeline agent

## One key pool for the whole process, a client per key
- **Files:** backend/services/key_manager.py, gemini_service.py
- **Change:** module-level `_PoolState` behind a lock, so all 7 `GeminiService` instances share it. The key is passed explicitly to `mark_*` and `record_usage`. Empty `GEMINI_API_KEYS` no longer crashes import; users get an Uzbek error at call time. A `GenerativeServiceClient` per key is injected into `model._client`, and `genai.configure` is no longer used (no more key race).
- **Note:** `_client` is a private attribute. requirements pins 0.8.0, 0.8.6 was tested.
- **Owner:** AI-pipeline agent

## Fixed Uzbek error messages
- **Change:** raw exception text never reaches the user. There are fixed messages for busy, timeout, unreadable photo, not homework, blocked, and service down.
- **Owner:** AI-pipeline agent

## check.py: event loop, size limit, assignment check, submission_id, XP, parent
- **Files:** backend/api/check.py
- **Change:** `process_light` runs in a thread. The upload is read in chunks with a 10MB cap. A missing `assignment_id` is dropped. The response gains `submission_id` and `gamification`. Web checks now run gamification (inside a savepoint) and notify_parent (8s timeout, own session).
- **Owner:** AI-pipeline agent

## chat.py: no more "None fani"; length limits
- **Change:** subject = submission → user → "matematika". Messages capped at 1000 characters, history at 20 turns. An empty message returns 400.
- **Checked (all AI entries):** py_compile, offline test 55/55, endpoint test on SQLite (Gemini faked), and a real SDK call with a fake key to confirm the per-key client works. Not tested on Postgres.
- **Contract:** `score_percentage` now counts ½ points. `incorrect_count` excludes partials. ½ problems have `is_correct=false`.

---

# Frontend agent (Diyorbek's session)

## Student: gallery upload and phone camera fallback
- **Files:** frontend/src/pages/student/StudentHome.jsx
- **Change:** a "Galereyadan yuklash" button. If the in-app camera fails, "Telefon kamerasi bilan olish" (`capture="environment"`) appears. Images are re-encoded as JPEG with a 2000px max side. Every path goes through one `submitImage()`.

## Student: assignment_id is now actually sent
- **Change:** activeAssignment is no longer reset when the subject changes. Submit reads it from a ref, and subjects match case-insensitively.

## Student: real progress, 60s timeout, retry
- **Change:** the spinner shows the photo, elapsed seconds and staged messages, plus a "Bekor qilish" button. An AbortController stops it at 60s. Buttons: "Qayta urinish", "Boshqa rasm yuklash", "Qayta suratga olish". Handles `not_homework` and `ocr_error`.

## Student: result view upgrade
- **Change:** photo thumbnail next to the result. Wrong and ½ problems open by default. The wrong step is highlighted ("xato shu yerda"). "🌍 Hayotiy misol" is shown. ½ ball and a "Yozuv noaniq — o'qituvchi tasdiqlasin" badge. XP comes from the backend `gamification`. Every wrong problem has an "AI'dan so'rash" button that opens AiChat about that exact problem.

## AI chat: safe markdown
- **Files:** frontend/src/components/Markdown.jsx (new), AiChat.jsx
- **Change:** builds React elements only (no dangerouslySetInnerHTML), so `<script>` comes out as plain text. No lookbehind regex, so old iOS works.

## Browser "Back" no longer sends users to the role picker
- **Files:** StudentHome, TeacherDashboard, ParentDashboard, DirectorDashboard
- **Change:** the history hijack is skipped in browser mode. Back closes the camera or detail view. The Telegram flow is unchanged.

## Parent: real career prediction, child switcher
- **Files:** frontend/src/pages/parent/ParentDashboard.jsx
- **Change:** fake data replaced with `/api/analysis/career-prediction`. Child switcher shown when there are 2+ children. link-parent sends `child_id`. 409 messages are shown. No infinite spinner without a telegramId. No more "null fanida".

## Teacher: fixes
- **Files:** frontend/src/pages/teacher/TeacherDashboard.jsx, TeacherProfile.jsx, TeacherStudent.jsx
- **Change:** grade select instead of the hardcoded '7'. Loading skeleton. No state mutation from sort. `createObjectURL` memoized. No empty "|". Angled chart labels. classroom-risks gets `telegram_id`. TeacherStudent no longer crashes on 404, and images load on demand (`include_images=false`). ½ and low-confidence marks shown. The lab branches were kept.

## Subjects shown with a capital letter; Uzbek strings
- **Files:** frontend/src/components/subject.js (new), several pages, StudentProfile, DirectorProfile, admin Sidebar/DashboardPage
- **Change:** `displaySubject()` and `lookupSubject()`. "Level/XP/Streak/Dashboard/Admin Panel" are now Uzbek. "So'ngi" → "So'nggi".

## Admin panel: /admin basename, lint 0, mobile drawer
- **Files:** admin_panel/src/** (App.tsx, Layout, Sidebar, pages)
- **Change:** basename comes from `import.meta.env.BASE_URL`. 19 lint errors down to 0. The sidebar is a drawer below 768px.
- **Note:** `tsc -b` fails only in dead files that aren't routed (TalimMap, KPIBar, Mavzular, Muammolar, Reyting import from an empty `src/data`). This doesn't block `vite build`.

## ErrorBoundary (needs wiring in App.jsx)
- **Files:** frontend/src/components/ErrorBoundary.jsx (new)
- **Status:** wired in frontend/src/App.jsx by the lab session: `<Routes>` is wrapped in `<ErrorBoundary>` (InstallPrompt stays outside), and `<Route path="*" element={<Navigate to="/" replace />} />` is the last route. `npm run build` passes.
- **Checked (all frontend entries):** `npx vite build` to the scratchpad passes for both frontend and admin, and admin `npm run lint` passes with 0 problems. **Not tested in a browser or on a phone.**
- **Owner:** Frontend agent

---

## Environment: local Postgres fixed (not a code change)
- **Why:** the `tekshirai` role and database didn't exist at all in local Postgres 18 (the `postgresql-x64-18` service on :5432), so the app got "password authentication failed".
- **Change:** created role `tekshirai` (password from `.env`) and database `tekshirai`. `pg_hba.conf` was switched to localhost `trust` only for the duration of the change, then restored from a backup copy. Verified that a wrong password is rejected again.
- **Checked:** the app connects with the `.env` credentials, the lifespan created the schema and lesson seed, `/api/health` and `/api/lessons/subjects` return 200 (also through the 5173 proxy). The DB is empty (no users); register through the app.
- **Owner:** Claude
