# Lumenlearn — Full-Stack LMS Platform

A complete, working Learning Management System built with React (Vite), Tailwind CSS, Node.js/Express, and MongoDB. Students can browse and enroll in courses, watch lectures, take quizzes, track progress, earn certificates, and leave reviews. Instructors can create and manage courses and see student/revenue stats.

## Stack

- **Frontend:** Vite, React, React Router, Redux Toolkit, Axios, Tailwind CSS, Framer Motion, React Hook Form, React Player, react-hot-toast
- **Backend:** Node.js, Express, MongoDB + Mongoose, JWT auth, bcryptjs, Multer + Cloudinary, Nodemailer, express-validator, Helmet, CORS, rate limiting

## Project structure

```
lms-platform/
├── client/     # React frontend (Vite)
└── server/     # Express API + MongoDB models
```

## Prerequisites

- Node.js 18+
- A MongoDB database (local `mongod`, or a free MongoDB Atlas cluster)
- (Optional, for file uploads) A Cloudinary account
- (Optional, for emails) SMTP credentials, e.g. a Gmail App Password

## 1. Backend setup

```bash
cd server
npm install
cp .env.example .env
```

Edit `.env` and set at minimum:

```
MONGODB_URI=mongodb://localhost:27017/lms
JWT_SECRET=some_long_random_string
JWT_REFRESH_SECRET=a_different_long_random_string
```

Cloudinary and SMTP variables are optional for local development — file upload routes and emails will simply fail gracefully (logged to console) if left as placeholders, so you can build/run the rest of the app without them.

Seed the database with sample instructors, students, courses, quizzes, enrollments, and reviews:

```bash
npm run seed
```

This creates:
- 5 instructors: `instructor1@lms.com` … `instructor5@lms.com` (password: `password123`)
- 20 students: `student1@lms.com` … `student20@lms.com` (password: `password123`)
- 1 admin: `admin@lms.com` (password: `admin123`)
- 12 published courses across 6 categories, each with a quiz
- Random enrollments, progress, and reviews for the seeded students

Start the API:

```bash
npm run dev
```

The API runs at `http://localhost:5000`, health check at `GET /api/health`.

## 2. Frontend setup

```bash
cd client
npm install
npm run dev
```

The app runs at `http://localhost:5173` and proxies `/api` requests to the backend (see `vite.config.js`), so no separate `VITE_API_URL` env variable is needed for local dev.

Log in with any of the seeded accounts above, or register a new account (choose "student" or "instructor" at signup).

## API overview

All endpoints are prefixed with `/api`.

| Resource | Routes |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `PUT /auth/update-profile`, `PUT /auth/change-password`, `POST /auth/forgot-password`, `PUT /auth/reset-password/:token` |
| Courses | `GET /courses`, `GET /courses/:id`, `POST /courses`, `PUT /courses/:id`, `DELETE /courses/:id`, `POST /courses/:id/lessons`, `PUT /courses/:id/lessons/:lessonId`, `DELETE /courses/:id/lessons/:lessonId`, `GET /courses/instructor/:id` |
| Enrollments | `POST /enrollments`, `GET /enrollments/user/:userId`, `GET /enrollments/course/:courseId`, `PUT /enrollments/:id/progress`, `DELETE /enrollments/:id` |
| Progress | `GET /progress/:userId/:courseId`, `PUT /progress/:userId/:courseId`, `POST /progress/complete-lecture`, `GET /progress/:userId` |
| Quizzes | `GET /quizzes/course/:courseId` (enrolled students / owner), `GET /quizzes/course/:courseId/manage` (owner/admin, includes correct answers), `POST /quizzes`, `PUT /quizzes/:id`, `DELETE /quizzes/:id` (owner/admin), `POST /quizzes/:id/submit`, `GET /quizzes/:id/results` |
| Reviews | `POST /reviews`, `GET /reviews/course/:courseId`, `PUT /reviews/:id`, `DELETE /reviews/:id` |
| Users | `GET /users/:id`, `GET /users` (admin), `POST /users/wishlist/:courseId`, `GET /users/wishlist`, `PUT /users/:id/deactivate` (admin) |

Auth uses a Bearer JWT (`Authorization: Bearer <token>`), issued on register/login (7-day expiry by default, configurable via `JWT_EXPIRE`). Course/quiz-authoring routes are restricted to `instructor`/`admin` roles via the `authorize()` middleware.

Certificates are issued automatically: when a student's `completedLectures` reach 100% of a course's lectures, the progress controller creates a `Certificate` document, marks progress as `certificateIssued`, and sends a notification email.

## What's implemented vs. simplified

**Fully implemented end-to-end:** registration/login/JWT auth with role-aware post-login redirect (students → student dashboard, instructors/admins → instructor dashboard, enforced on the backend via `authorize()` and mirrored on the frontend via `ProtectedRoute`), password reset flow (email link → `/reset-password/:token` page), full course create/edit workflow (dedicated editor page, pre-populated on edit, image upload with preview/replace/remove backed by a real `/api/uploads/thumbnail` endpoint, draft ⇄ published toggle), professional delete confirmation dialogs (no `window.confirm`/`alert` anywhere), search/filter/sort/pagination with skeleton loading and retry-able error states, enrollment, lecture completion + automatic progress percentage + automatic certificate issuance with a public verification page, quiz taking with scoring and time limits, reviews with edit/delete for the review's own author and auto-recalculated course ratings, wishlist, instructor dashboard with published/draft/rating stats and revenue estimates, student dashboard with in-progress/completed views and certificate links.

**Security hardening applied in this pass:** course lesson/section endpoints (`addLesson`/`updateLesson`/`deleteLesson`) previously only checked the caller's *role*, not whether they owned the specific course — any instructor could edit another instructor's curriculum. Fixed by adding an ownership check identical to the one already used on `updateCourse`/`deleteCourse`. The same gap existed on quiz creation and on viewing a course's enrollment list; both now verify the requesting user owns the course (or is an admin) before proceeding. A further gap: `GET /courses/instructor/:id` returned an instructor's **draft** courses to any anonymous visitor who knew or guessed the instructor's ID — fixed with an `optionalAuth` middleware so only the owning instructor (or an admin) sees non-published courses in that list. The general course-listing endpoint now supports an admin-only `status=all` view (for the new admin dashboard) that's silently scoped back to `published` for anyone who isn't an admin, so it can't be used to enumerate drafts either.

**Admin dashboard (new in this pass):** `/admin/dashboard`, gated to the `admin` role. Three tabs — platform overview (user/course/enrollment/revenue counts, average rating, recent signups and enrollments), user management (filter by role, deactivate/reactivate with a confirm dialog, self-deactivation blocked on the backend), and course moderation (view every course regardless of status, remove any course). Backed by `GET /api/admin/stats` and the existing user/course endpoints extended with the new `status=all` and `/users/:id/activate` support.

**Simplified for this build** (clearly marked in code, straightforward to extend):
- Admin analytics dashboard isn't built (the `admin` role and its authorization checks exist throughout the API).
- Payment processing is a placeholder: enrollment records a `paid`/`free` status with no real charge. Integrate Stripe (or similar) before accepting real payments.

## Deploying the API (Render / Railway)

- **Build command:** `npm install && npm run check:startup`. The check loads the server and every file it requires; if a file or dependency is missing, the *build fails* with a clear error instead of the service crash-looping after deploy.
- **Start command:** `npm start`. Root directory: `server`.
- **Environment variables:** see `server/.env.example` (at minimum `MONGODB_URI`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CLIENT_URL`, `TRUST_PROXY=1`).
- If the service logs `Cannot find module './routes/...'` or similar, files are missing from your repository: copy the whole `server/` and `client/` folders from the latest release over your project, commit them (`git add -A`), and push.

## Dependencies and file uploads

- **Uploads.** Images are streamed to Cloudinary by a small storage engine in `server/middleware/upload.js` (it replaces the `multer-storage-cloudinary` wrapper, which was tied to a vulnerable Cloudinary SDK). Cloudinary only ever receives server-chosen values (fixed folder, a random `public_id`), never the client's filename. Thumbnails accept JPG, PNG and WEBP up to 5MB; an oversized or interrupted upload is cut off cleanly and answered with a 400.
- **Audit status.** `npm audit --omit=dev` reports 0 vulnerabilities for the server. The client reports 2 moderate findings in `react-router` / `react-router-dom` 6.x (an open-redirect issue for user-controlled URLs passed to `<Link>` / `navigate()`, and a server-side-rendering issue). This app is a client-side SPA and only navigates to internal paths, so it isn't exposed in practice; the fix is a major-version upgrade to React Router 7 and should be done and tested deliberately rather than bundled into a patch.
- **Email.** SMTP connections now time out after 10-20 seconds instead of hanging, and the password-reset email is sent in the background so the response time doesn't reveal whether an address has an account.

## Sessions and token refresh

- Login/registration return a short-lived **access token** and a longer-lived **refresh token** (`JWT_EXPIRE` / `JWT_REFRESH_EXPIRE`).
- `POST /api/auth/refresh` with `{ "refreshToken": "..." }` returns a new access token and a new refresh token while the user stays active. The web client calls it automatically when a request gets a 401, replays that request, and only signs the user out if the refresh fails. Concurrent requests share one refresh call.
- **Revocation.** Every user has a `tokenVersion`, embedded in their tokens. Changing or resetting a password bumps it, which signs the account out on every other device. `POST /api/auth/logout` with `{ "allDevices": true }` does the same on demand. Deactivated users are refused at refresh time.
- Refresh tokens are marked `typ: "refresh"` and can't be used as access tokens; `JWT_REFRESH_SECRET` must differ from `JWT_SECRET` (the refresh endpoint refuses to run otherwise).
- Existing sessions keep working after upgrading (tokens without a version count as version 0).
- Once both the web client and the mobile app are on the refresh-aware versions, you can shorten `JWT_EXPIRE` (e.g. `15m`) so a stolen access token is only useful briefly. Don't shorten it before the clients are updated, or users will be signed out every time it expires.

## Access rules enforced by the API

These are enforced on the server (and covered by `server/tests`, run with `npm test`), not just hidden in the UI:

- **Your own data only.** `/progress/:userId/...`, `/enrollments/user/:userId` and `/certificates/user/:userId` only answer for the signed-in user (or an admin). `GET /users/:id` returns just public fields for anyone else.
- **Course content is gated.** `GET /courses/:id` is public, but video URLs and resources are only returned for *preview* lectures unless the caller is enrolled, the course's instructor, or an admin. Drafts are 404 to everyone else. `GET /courses` always lists published courses only (admins can pass `status=all|draft`).
- **Progress and certificates require enrollment.** `POST /progress/complete-lecture` needs an active enrollment and a lecture that belongs to the course. Certificates are issued once, atomically. Quizzes and reviews also require enrollment.
- **Enrollment.** Only published courses can be enrolled in. Paid courses are refused (HTTP 402) because no payment provider is integrated; set `ALLOW_DEMO_ENROLLMENT=true` to allow demo enrollments (recorded as payment `pending`, amount 0).
- **Quizzes are managed by the course's instructor (or an admin) only.** From the instructor dashboard, the quiz icon (or *Manage quizzes* on the course editor) opens `/instructor/courses/:id/quizzes`, where quizzes can be created, edited and deleted. The server validates every quiz (2-6 options per question, a valid correct answer, passing score 0-100, 30 s-4 h time limit, at most 100 questions) and ignores client-supplied `attempts`. Correct answers are only ever sent to the owner/admin endpoint; students receive them only in a submit result. Deleting a quiz also removes its scores from students' progress; editing keeps existing attempts.
- **Instructors can only set whitelisted course fields.** `rating`, `studentsCount`, `instructor` etc. are ignored if sent. A course needs at least one lecture to be published.
- **Deleting a course** also removes its enrollments, progress, reviews and quizzes. Issued certificates are kept (they store the course title).
- **Input hygiene.** `$operator` / dotted keys are stripped from body, query and params; list endpoints cap page size at 50 and only accept known `sort` values.

## API overview additions in this pass

| Resource | Routes |
|---|---|
| Uploads | `POST /uploads/thumbnail` (instructor/admin, multipart `thumbnail` field, returns the hosted image URL) |
| Certificates | `GET /certificates/verify/:code` (public), `GET /certificates/user/:userId` |
| Admin | `GET /admin/stats` (admin-only platform overview) |

## Still open

- Accessibility: skip-to-content link and breadcrumbs are in place on the course detail and course editor pages; a full audit (focus trapping in modals, complete ARIA labeling, keyboard-only walkthrough) hasn't been done.
- Admin course moderation removes a course outright; there's no "unpublish with a reason" or flagging workflow.
- No automated tests are included — recommend adding integration tests for the auth/ownership checks in particular, since those are the highest-value regressions to catch.

## Deployment notes

- **Backend env:** besides the variables in `server/.env.example`, set `CLIENT_URL` to your deployed frontend URL, `TRUST_PROXY=1` when behind Render/Railway/Heroku, and (demos only) `ALLOW_DEMO_ENROLLMENT=true`.
- **Frontend:** `client/vercel.json` and `client/public/_redirects` make deep links (e.g. refreshing `/courses/123` or opening a password-reset email link) fall back to `index.html` on Vercel / Netlify.

- **Frontend:** Deploy `client/` to Vercel/Netlify. Set the build command to `npm run build`, output directory `dist`. Since the app currently relies on Vite's dev-server proxy for `/api`, add an environment-aware base URL in `src/services/api.js` (e.g. `baseURL: import.meta.env.VITE_API_URL || '/api'`) and set `VITE_API_URL` to your deployed API's URL.
- **Backend:** Deploy `server/` to Render/Railway. Set all `.env` variables in the host's dashboard, and set `CLIENT_URL` to your deployed frontend's URL (used for CORS and password-reset links).
- **Database:** Use MongoDB Atlas; set `MONGODB_URI` to your Atlas connection string with a database user scoped to that database.
