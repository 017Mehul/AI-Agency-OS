# AI Agency OS

AI Agency OS is a provider-independent operating system for AI agencies covering AI videos, websites, apps, automations, UI/UX, lead generation, proposals, approvals, follow-ups and analytics.

**Made by Mehul Gupta · MG Labs Co.**

## Architecture

Mission → Orchestrator → Task DAG → Specialized Agents → QA → Human Approval → Execution → Follow-up → Analytics

External outreach and irreversible actions remain approval-gated.

## Providers

The AI layer is provider-independent and can use NVIDIA or OpenAI through environment configuration. Supabase provides persistence and Activepieces provides workflow automation.

## Quick start

1. Clone the repository.
2. Copy `.env.example` to `.env`.
3. Configure the deployment environment with the required credentials.
4. Deploy the API and static frontend on a compatible Node/serverless platform.

Never commit `.env`, API keys, Supabase service tokens, Activepieces secrets, or deployment credentials.

## Project structure

- `api/` — HTTP API routes
- `lib/` — core configuration, AI providers, Supabase and automation adapters
- `public/` — web control plane
- `docs/` — architecture and deployment documentation
- `.github/workflows/` — CI and secret scanning

## Production infrastructure

The reference backend uses a dedicated Supabase project for persistence and Activepieces for workflow execution. Provider credentials are deployment-time secrets and are intentionally absent from this repository.

## Security

See [SECURITY.md](SECURITY.md).

## License

MIT.

## Author

**Mehul Gupta**  
**MG Labs Co**

### Offline QA contract check

`npm test` runs the synthetic review contract without Supabase or AI credentials. The check
covers absent reviewers, provider errors, malformed verdicts, approval, and the
QA inspector’s recursion guard. Tasks no longer bypass mandatory review by setting
`qa_required: false`; enable the seeded `qa-inspector` before executing missions.
Drafts in these tests are fixture data only and never leave the machine.

The offline replay also drives the real mission-engine entry point with in-memory
database and AI responses. It proves that a synthetic task waits for an approval,
that missing QA blocks the dependent task, and that a valid review releases it.
Run only the replay with `node --test tests/synthetic-draft-replay.test.js`.
