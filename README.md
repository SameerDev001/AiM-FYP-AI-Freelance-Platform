# AiM: AI-Mediated Freelance Platform

AiM is a web platform that connects clients with software developers. Instead of open bidding, AiM:

1. helps the client write a clear project brief with an AI scoping assistant;
2. estimates the cost and duration from Pakistani market prices;
3. shortlists suitable developers with vector search and a fairness reranker.

AI only assists. It never sets a price, accepts a contract or releases a payment. Every AI feature has a manual fallback.

This is our final year project for the BS degree at FAST-NUCES Chiniot-Faisalabad (2026).

## Team

| Member | GitHub | Role |
|---|---|---|
| Sameer Ali | [@SameerDev001](https://github.com/SameerDev001) | Team lead. Backend core, database, authentication and roles, profiles, admin |
| Abdullah Saood | [@AbdullahSaood850](https://github.com/AbdullahSaood850) | AI integrations, project scoping, ML pricing service, cost estimation, matching engine |
| Jawad | [@JawadBuildsAI](https://github.com/JawadBuildsAI) | Frontend and UI/UX. Pages, layout, theme, client and developer workspaces |

## Features

| Module | Status | What it does |
|---|---|---|
| Account and identity | Done | Sign up and sign in with Clerk (email or social), client or developer role onboarding, role-based access, profiles with avatar, skills and contact details, idle sign-out |
| AI project scoping | Done | A chat assistant asks the client questions and fills a structured brief. The brief gets a completeness score and is locked when it reaches 80%. Locked briefs cannot be edited. A manual form is used when no AI key is set |
| Cost and duration estimation | Done | A self-trained ML model (gradient boosting) estimates cost in PKR, duration and a per-deliverable breakdown. A rule-based estimator is the fallback |
| Developer matching | Done | Takes the top 50 developers by embedding similarity, then reranks to a shortlist of 5 with a cap on already well-exposed developers. Clients invite developers and developers accept or decline |
| Guest trial | Done | Visitors can try the scoping assistant without an account. The trial is rate-limited, and the conversation is imported after sign-up |
| Admin dashboard | Done | Platform statistics for admins |
| Negotiation, contracts and milestones, ratings, disputes | Planned | Module skeletons exist. Development continues |

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, TypeScript, Material UI, TanStack Query, Zustand, React Hook Form, Zod |
| Backend | NestJS, TypeScript, Prisma ORM, Swagger, Helmet, rate limiting |
| Database | PostgreSQL with pgvector (Supabase) |
| Authentication | Clerk |
| AI | Google Gemini (chat and 1536-dimension embeddings). OpenAI is a supported alternative |
| Pricing model | Python, FastAPI, scikit-learn |
| Testing | Vitest (unit, e2e and live suites), a Python test script for the pricing service |

## Repository structure

```
AiM-FYP/
├── frontend/              React + Vite web app
│   └── src/
│       ├── pages/         Landing, auth, client, developer, admin and profile pages
│       ├── components/    Layout, auth, profile, workspace and shared components
│       ├── services/      API clients for each backend module
│       └── test/          Frontend tests
├── backend/               NestJS API
│   ├── prisma/            Schema, migrations, seed and helper scripts
│   └── src/
│       ├── modules/       auth, users, scoping, pricing, matching, trial, admin, ...
│       └── integrations/  AI provider (Gemini / OpenAI) and pricing model client
├── ml/pricing-service/    Python pricing model: data, training and FastAPI service
└── docs/                  Database design
```

## Getting started

### Prerequisites

- Node.js 20 or newer and npm
- Python 3.11 or newer (for the pricing service)
- A PostgreSQL database with the `vector` extension. A free Supabase project works
- A Clerk application, for the publishable and secret keys
- Optional: a Gemini API key from [Google AI Studio](https://aistudio.google.com). Without it, scoping uses the manual form

### 1. Clone

```bash
git clone https://github.com/SameerDev001/AiM-FYP-AI-Freelance-Platform.git
cd AiM-FYP-AI-Freelance-Platform
```

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env          # then fill in DATABASE_URL, Clerk keys and GEMINI_API_KEY
npx prisma migrate deploy     # creates the tables and enables pgvector
npx prisma generate
npm run start:dev
```

The API runs at `http://localhost:3000/api`. The Swagger docs are at `http://localhost:3000/api/docs`.

To change a user's role, run `npm run user:set-role -- someone@example.com ADMIN` (roles: `CLIENT`, `DEVELOPER`, `ADMIN`).

### 3. Pricing service

```powershell
cd ml/pricing-service
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app:app --port 8001
```

The trained model (`model.joblib`) is included, so you do not need to retrain before running the service. See [ml/pricing-service/README.md](ml/pricing-service/README.md) for the dataset, training and model comparison. If the service is not running, the backend uses its rule-based fallback estimator.

### 4. Frontend

```bash
cd frontend
npm install
cp .env.example .env.local    # set VITE_CLERK_PUBLISHABLE_KEY
npm run dev
```

Open `http://localhost:5173`.

## Environment variables

All variables are listed with comments in [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example). The main ones are:

| Variable | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | backend | PostgreSQL connection string |
| `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY` | backend | Clerk authentication |
| `GEMINI_API_KEY` | backend | AI scoping and embeddings. Leave empty for manual mode |
| `PRICING_SERVICE_URL` | backend | URL of the Python pricing service |
| `VITE_API_BASE_URL` | frontend | Backend API URL |
| `VITE_CLERK_PUBLISHABLE_KEY` | frontend | Clerk authentication |

Never commit `.env` or `.env.local` files. They are ignored by git.

## Testing

```bash
# Backend
cd backend
npm test                                        # unit tests
npm run test:e2e                                # end-to-end tests
npx vitest run --config ./vitest.config.live.ts # live tests (need Gemini and the pricing service)

# Frontend
cd frontend
npm test

# Pricing service
cd ml/pricing-service
.\.venv\Scripts\python.exe test_pricing.py
```

## Documentation

- [Database design](docs/DATABASE_DESIGN.md)
- [Pricing model](ml/pricing-service/README.md)

## License

This project was built for academic purposes as a final year project. All rights reserved by the authors.
