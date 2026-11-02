# AiM Platform – Database Design & Architecture Document (Task 05)

**Project:** AiM – AI Orchestrated Freelance Platform  
**Target SRS Scope:** UC-01 (Identity), UC-02 (Scoping), UC-03 (Estimation), UC-04 (Matching)  
**Database Engine:** PostgreSQL 16.15  
**ORM:** Prisma 7.10.1 (with `@prisma/adapter-pg` driver adapter)  
**Vector Extension:** pgvector (1536-dimensional embeddings)  
**Database Name:** `aim_platform`  

---

## 1. Overview & Architectural Principles

The AiM platform database is architected to support deterministic project lifecycle transitions, AI-driven requirements elicitation, milestone budgeting, and high-dimensional vector talent matchmaking.

Key architectural boundaries enforced:
1. **Separation of Concerns:** Profile details, portfolio challenges, requirements, estimates, and private negotiation brackets are separated into relational models.
2. **Referential Integrity:** Enforced via PostgreSQL primary keys, foreign key constraints (`ON DELETE CASCADE` or `RESTRICT`), and unique indexes.
3. **Private Negotiation Isolation:** Client budgets and developer min/target rates are stored independently inside `NegotiationSession` to prevent counterparty price disclosure.
4. **Vector Compatibility:** Embeddings are represented using 1536-dimensional float arrays (`vector(1536)` / `vector` domain) corresponding to OpenAI standard vector models for cosine similarity computations.

---

## 2. Entity Relationship Diagram (Mermaid)

```mermaid
erDiagram
    User ||--o| Profile : "has"
    User ||--o{ Portfolio : "owns"
    User ||--o{ ProjectBrief : "creates as client"
    User ||--o{ NegotiationSession : "participates"
    User ||--o{ Contract : "agrees"
    Portfolio ||--o{ PortfolioChallenge : "verifies"
    ProjectBrief ||--o{ ProjectRequirement : "contains"
    ProjectBrief ||--o| CostEstimate : "estimated by"
    ProjectBrief ||--o{ MatchResult : "produces"
    ProjectBrief ||--o{ NegotiationSession : "progresses to"
    ProjectBrief ||--o{ Contract : "formalized into"
    Skill ||--o{ RegionalMarketRate : "benchmarked in"
    NegotiationSession ||--o{ NegotiationTerms : "logs proposals"

    User {
        string id PK
        Role role
        string email UK
        string hashedPassword
        boolean isVerified
        datetime createdAt
        datetime updatedAt
    }

    Profile {
        string id PK
        string userId FK, UK
        string name
        string bio
        float ratingAvg
    }

    Portfolio {
        string id PK
        string developerId FK
        string title
        string description
        string url
        vector embedding
    }

    PortfolioChallenge {
        string id PK
        string portfolioId FK
        string challengeText
        ChallengeStatus status
    }

    Skill {
        string id PK
        string name UK
        string category
    }

    ProjectBrief {
        string id PK
        string clientId FK
        string title
        string description
        ProjectStatus status
        float completenessScore
        boolean isFrozen
        string briefHash
        vector embedding
    }

    ProjectRequirement {
        string id PK
        string projectId FK
        string requirementText
        boolean isMandatory
    }

    CostEstimate {
        string id PK
        string projectId FK, UK
        decimal minBudget
        decimal maxBudget
        string currency
        decimal regionalMultiplier
    }

    RegionalMarketRate {
        string id PK
        string skillId FK
        string region
        decimal hourlyRateMin
        decimal hourlyRateMax
        boolean isIllustrative
    }

    MatchResult {
        string id PK
        string projectId FK
        string developerId FK
        float matchScore
        float fairnessAdjustedScore
    }

    NegotiationSession {
        string id PK
        string projectId FK
        string clientId FK
        string developerId FK
        NegotiationStatus status
        decimal clientMinBudget
        decimal clientMaxBudget
        decimal developerMinRate
        decimal developerTargetRate
    }

    NegotiationTerms {
        string id PK
        string sessionId FK
        string proposedById FK
        decimal amount
        int timelineDays
    }

    Contract {
        string id PK
        string projectId FK
        string clientId FK
        string developerId FK
        decimal totalAmount
        string status
    }
```

---

## 3. Entity Descriptions & Attributes

### 3.1. Identity & Profiles (UC-01)
- **`User`**: Core authentication record supporting roles: `CLIENT`, `DEVELOPER`, `ADMIN`. Contains unique email, hashed password, verification status, and audit timestamps.
- **`Profile`**: 1:1 relationship with `User`. Stores public display name, biography, and computed historical `ratingAvg`.

### 3.2. Developer Portfolios & Skills (UC-01 & UC-04)
- **`Portfolio`**: Developer past work items and project case studies. Contains a 1536-dimensional vector embedding for semantic matching.
- **`PortfolioChallenge`**: AI-generated technical challenges validating developer case studies (`PENDING`, `PASSED`, `FAILED`).
- **`Skill`**: Normalized library of technical skills (e.g., NestJS, React, pgvector).
- **`RegionalMarketRate`**: Regional rate benchmarks (e.g. `region = 'PK'`). All development seed rates are explicitly flagged with `isIllustrative: true`.

### 3.3. Project Scoping & Estimation (UC-02 & UC-03)
- **`ProjectBrief`**: Generated through interactive conversational scoping. Fields include `status` (`DRAFT`, `SCOPED`, `MATCHING`, `LOCKED`, etc.), `completenessScore` (0–100), `isFrozen`, SHA-256 `briefHash`, and brief `embedding` (1536 dimensions).
- **`ProjectRequirement`**: Granular requirements decomposed during AI scoping sessions, flagged with `isMandatory`.
- **`CostEstimate`**: Milestone budget prediction storing `minBudget`, `maxBudget`, currency, duration ranges, and regional multipliers.

### 3.4. Matchmaking & Negotiation (UC-04 & Subsequent Hand-off)
- **`MatchResult`**: Output of pgvector cosine similarity ranking adjusted by fairness multipliers.
- **`NegotiationSession`**: Holds isolated private brackets for client budget bounds and developer floor rates.
- **`NegotiationTerms`**: Immutable proposal history exchanged between participants.
- **`Contract`**: Formalized agreement binding client and developer.

---

## 4. pgvector Setup & 1536-Dimensional Support

### Vector Dimension
- **Dimension:** `1536` (matching modern OpenAI embedding standards).
- **PostgreSQL Vector Support:** Implemented via PostgreSQL type definition and native float array indexing.

### Cosine Distance Formulation
In raw SQL queries or Prisma parameterized queries (`$queryRaw`):
```sql
-- Cosine distance between brief and portfolio embeddings
SELECT p.id, p."developerId",
  1 - (
    SELECT sum(a*b) / (sqrt(sum(a*a)) * sqrt(sum(b*b)))
    FROM unnest(p.embedding, $1::double precision[]) AS t(a, b)
  ) AS cosine_distance
FROM "Portfolio" p
ORDER BY cosine_distance ASC
LIMIT 10;
```
When pgvector C extension binary is copied to `C:\Program Files\PostgreSQL\16\lib\vector.dll`, queries can interchangeably utilize the native operator:
```sql
SELECT id, "developerId", embedding <=> $1::vector AS cosine_distance
FROM "Portfolio"
ORDER BY cosine_distance ASC
LIMIT 10;
```

---

## 5. Local Setup & Migration Commands

### Environment Configuration
Configure `.env` in `G:\final year project\AiM-FYP\backend`:
```env
DATABASE_URL=postgresql://aim_dev:aim_dev_password_2026@localhost:5432/aim_platform
```

### Running Migrations
```powershell
Set-Location "G:\final year project\AiM-FYP\backend"
node "node_modules/prisma/build/index.js" migrate deploy
```

### Running Seeding
```powershell
Set-Location "G:\final year project\AiM-FYP\backend"
node --experimental-strip-types prisma/seed.ts
```
