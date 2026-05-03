# An Intelligent Financial Advisor

This repository is a public checkpoint of my project An Intelligent Financial Advisor. All model training data that was sourced personally, and any information deemed confidential by myself have been stripped to create this public repository.

A full-stack financial advisor platform for Hong Kong equities, combining:
- **Frontend**: Next.js dashboard (portfolio view, charts, recommendations)
- **Backend**: Node/Express API gateway
- **Model Services**: Python-based market data + inference utilities

This repository also includes isolated walkforward research artifacts under `research_walkforward_rigorous/`.

---

## Project Structure

- `frontend/` - Next.js app
- `backend/` - Express API + Python service integration
- `research_walkforward_rigorous/` - isolated walkforward evaluation outputs/code
- `intermediate walkforward results/` - archived intermediate DB/CSV outputs

---

## Local Run Instructions

### 1) Prerequisites

- Node.js **20+**
- npm **10+**
- Python **3.8+**

### 2) Backend

```bash
cd backend
npm install
pip3 install -r requirements.txt
npm run dev
```

Backend default URL: `http://localhost:3001`

### 3) Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend default URL: `http://localhost:3000`

### 4) Environment (Frontend)

Frontend reads:
- `NEXT_PUBLIC_API_URL` (falls back to `http://localhost:3001`)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_KEY`

For local development, if `NEXT_PUBLIC_API_URL` is not set, it uses localhost backend.

---

## Deployment Access Link

- **Production Access URL**: `http://4.194.58.0`
- **API Base (if direct)**: `http://4.194.58.0/api`

> This deployment uses a **static public IP address**.

---

## Notes

- Deployment automation is configured via:
  - `.github/workflows/deploy.yml`
  - `scripts/redeploy.sh` (VM-side poll-based redeploy)
- Runtime DB artifacts (`*.db`, `*.db-wal`, `*.db-shm`) are not committed.
