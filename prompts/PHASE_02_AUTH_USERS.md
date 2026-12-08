# Prompt — Phase 2: Authentication and User Discovery

Implement Phase 2 only, following the architecture and security docs.

Requirements:
- MongoDB connection with clear startup failure handling.
- User model with normalized unique email, display name, passwordHash and timestamps.
- Register, login, logout and current-user endpoints.
- bcrypt password hashing; never return passwordHash.
- Zod validation, centralized errors, auth middleware, login rate limiting and Helmet.
- Prefer httpOnly, sameSite cookies; configure secure cookie behavior by environment and exact CORS origin.
- Protected React routes and functional login/register forms with validation/loading/error states.
- User search/list endpoint excludes the current user and requires auth.
- No conversation messaging or Ghost Mode in this phase.

Tests:
- registration success;
- duplicate email rejected;
- wrong password rejected;
- protected endpoint rejects anonymous user;
- password hash absent from API response.

Do not log credentials or tokens. Return structured worker report.
