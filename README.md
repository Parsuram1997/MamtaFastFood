# Mamta Fast Food Center — WhatsApp Ordering & Restaurant Management System

**Tagline:** *Har Bite Mein Swad!*

## Architecture
- **Backend:** Python FastAPI + SQLAlchemy + Alembic + PostgreSQL (with SQLite fallback for local dev/tests)
- **Frontend:** React + Vite + Tailwind CSS
- **Realtime:** Server-Sent Events (SSE) at `/api/orders/stream`
- **Ordering Channel:** AiSensy WhatsApp Flows (`POST /api/webhooks/aisensy/order`, `GET /api/menu/aisensy-catalog`)

## Default Accounts
- **Owner:** `owner` / `Admin@123`
- **Staff 1:** `brother1` / `Staff@123`
- **Staff 2:** `brother2` / `Staff@123`

## Production Deployment (PostgreSQL)
1. Create a PostgreSQL database `mamta_fast_food` and set `DATABASE_URL` in `backend/.env`:
   ```env
   DATABASE_URL=postgresql+psycopg://postgres:yourpassword@localhost:5432/mamta_fast_food
   SECRET_KEY=your-strong-random-secret
   ```
2. Run backend:
   ```bash
   cd backend
   .venv/Scripts/uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
3. Build & serve frontend:
   ```bash
   cd frontend
   npm run build
   ```
4. Configure AiSensy:
   - Set your AiSensy API Key & Webhook Secret in **WhatsApp Integration** (`/whatsapp`).
   - Point AiSensy Flow order submission to `POST https://your-domain.com/api/webhooks/aisensy/order` with `X-Webhook-Secret`.
