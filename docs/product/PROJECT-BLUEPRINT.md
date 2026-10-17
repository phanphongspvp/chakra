# Project Blueprint — AI Speaking Companion

**Version:** 1.0  
**Status:** Product design approved; technical details pending implementation

## Vision

A mobile-first AI speaking companion helping an A1–A2 English learner work toward B1 with short, enjoyable speaking sessions. In parallel, use the project to learn software architecture and VPS/DevOps operations. B1 is a learning goal, not a guarantee or a conclusion inferred from XP.

## Approved decisions

### Core experience
- **2.1 Daily Suggested Topic:** suggest a topic, allow changing it.
- **2.2 Turn-based Voice:** tap to record, stop/send, AI replies with speech; no forced thinking-time limit.
- **2.3 End-of-Session Feedback:** avoid interrupting for corrections; foreground one valuable correction after the session.
- **2.4 Progressive Hints:** vocabulary → sentence structure → example answer; allow translation of the question.
- **2.5 Flexible Session:** default 5 minutes; optionally 10/15; learner may stop early or continue.

### Anti-burnout
- **3.1 Comeback Friendly:** no loss of progress after time away; gentle ~2-minute return session.
- **3.2 Hybrid Motivation:** measurable practice/skill progress with small rewards; XP is not CEFR.
- **3.3 Adaptive + User Control:** automatic difficulty adaptation, with Easier/Harder/Change Topic controls.
- **3.4 Gentle Reminders:** opt-in, off by default, configurable, no notification spam; after MVP.

### MVP
- **4.1 Usable MVP:** complete topic → speaking → hints → finish → feedback → save loop.
- **4.2 Private Multi-user Ready:** separate user data, login, no public signup.
- **4.3 Smart History:** text transcripts, learning corrections/notes/progress; no long-term raw audio by default.
- **4.4 Mobile-first PWA:** responsive web, installability in MVP, browser-dependent features and online AI.

### AI architecture
- **5.1 Chained:** speech-to-text (STT) → language model (LLM) → text-to-speech (TTS).
- **5.2 Provider abstraction:** independent STT/LLM/TTS interfaces; start with external OpenAI APIs, not locally hosted models.
- **5.3 Structured memory:** PostgreSQL persists history; context builder selects recent turns, profile, relevant notes.
- **5.4 Lightweight reliability:** timeout, bounded retries, per-turn idempotency, API-cost guards, partial recovery.

### Infrastructure
- **6.1 Single VPS:** 2 GB RAM / 40 GB disk; Docker Compose; Caddy serves PWA and proxies Fastify; PostgreSQL private.
- **6.2 GitHub Actions + GHCR:** CI/build on hosted runners; pinned image tags; human-approved SSH deployment.
- **6.3 Lightweight operations:** health monitoring, Telegram alerts, offsite encrypted database backups, restore drill.
- **6.4 Defense in depth:** SSH key, firewall, TLS, authz, quotas, private DB, protected secrets, least privilege.

### Development
- **7.1 Vertical slices:** usable end-to-end deliverables, beginning with walking skeleton.
- **7.2 Spec-driven AI development:** requirement → lightweight spec → GitHub issue → agent code → test/review → human merge.
- **7.3 Risk-based testing:** unit, integration, mocked AI browser smoke, separate real-model evaluation, real-device audio.
- **7.4 Dual validation:** technical release gate and 14-day learning pilot (~8 sessions as a non-punitive target).

## Delivery milestones

| Milestone | Deliverable |
|---|---|
| M1 Walking Skeleton | Running web/API foundation, private login & DB in later M1 issues, HTTPS VPS release |
| M2 First Voice Conversation | Multi-turn STT → LLM → TTS |
| M3 Usable Learning MVP | Topic, hints, session, feedback, persisted history |
| M4 Personalized Learning | Structured memory, controlled adaptation |
| M5 Operational Readiness | Hardened operations, tested recovery, monitoring (baseline security/backup must exist before first production use) |

## Explicit exclusions from initial MVP

Realtime speech-to-speech, offline AI conversations, public sign-up, extensive gamification, scheduled Telegram study reminders, vector DB, Kubernetes, dedicated queues, advanced CEFR certification.

## Success criteria

Technical: protected user data, end-to-end learning loop, controlled API spending/failures, device voice test, passing CI, monitored HTTPS service, tested offsite restore. Learning pilot: assess ease of starting, motivation, speaking confidence and usefulness of feedback. Never treat a 14-day trial as proof of B1 proficiency.
