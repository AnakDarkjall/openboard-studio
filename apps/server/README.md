# OpenBoard Studio — Server (`apps/server`)

This directory is reserved for the **Phase 3 (Persistence)** and **Phase 4 (Real-Time Collaboration & Auth)** backend implementation:

- **HTTP API**: Fastify + TypeScript
- **Database**: PostgreSQL + Prisma ORM (see `../../DATABASE_SCHEMA.md`)
- **Realtime**: Yjs + `y-websocket` with backend-enforced RBAC (see `../../API_DOCUMENTATION.md`)
- **Asset Storage**: MinIO / S3-compatible presigned uploads

In Phase 1, the frontend (`apps/web`) operates against a clean `localStorage`-backed persistence layer that mirrors the Phase 3 API contracts so backend integration requires minimal UI changes.
