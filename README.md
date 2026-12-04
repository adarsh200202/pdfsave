# DocVault — Editable PDF Staff Management System

Full-stack enterprise web application for managing **existing editable AcroForm PDF documents** between **Super Admin** and **Staff**, featuring isolated per-staff working copies, PDF.js browser editing, `pdf-lib` real PDF form generation & submission flattening/locking, field-level change tracking, immutable audit logs, side-by-side comparison, reopen workflows, and CSV reporting.

## Architecture Overview

- **Frontend (`frontend/`)**: React 18, Vite, JavaScript, Tailwind CSS, React Router v6, Axios, Context API, `pdfjs-dist` (PDF.js).
- **Backend (`backend/`)**: Node.js (ESM), Express.js, Mongoose (MongoDB), `pdf-lib`, JWT authentication, `bcryptjs` password hashing, Multer memory validation, private disk PDF storage (`backend/uploads/`).
- **PDF Lifecycle**:
  1. **Original PDF (`uploads/originals/`)**: Stored privately and never overwritten. Inspected via `pdf-lib` on upload to extract existing AcroForm fields (`PDFTextField`, `PDFCheckBox`, `PDFRadioGroup`, `PDFDropdown`, `PDFOptionList`, `PDFSignature`, plus date field detection). Non-editable/flat PDFs trigger an explicit editability warning with optional overlay mode opt-in.
  2. **Working Copy (`uploads/working/`)**: Each assigned staff member receives an independent PDF copy. Saving a draft writes field values back into the AcroForm PDF via `pdf-lib` and captures a `DocumentRevision` + field-level `ActivityLog` diffs.
  3. **Final Submitted PDF (`uploads/submitted/`)**: Submitting embeds signatures, applies final AcroForm field values, flattens/locks the PDF via `pdf-lib`, marks the assignment as `locked`, and blocks further edits unless Super Admin explicitly reopens it.
  4. **Revisions (`uploads/revisions/`)**: Preserves snapshots across initial assignment, drafts, submissions, and admin reopen events.

## Prerequisites

- Node.js `v20+` (verified on `v22.16.0`)
- npm `v10+`
- MongoDB Atlas or local MongoDB instance

## Environment Setup

### 1. Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and configure:

```env
PORT=5000
NODE_ENV=development
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=a_long_random_secret_at_least_32_characters
JWT_EXPIRES_IN=12h
CLIENT_URL=http://localhost:5173
MAX_FILE_SIZE_MB=20
AUTO_SEED_ADMIN=true
AUTO_SEED_STAFF=true
ADMIN_SEED_NAME=Super Admin
ADMIN_SEED_EMAIL=admin@docvault.local
ADMIN_SEED_PASSWORD=ChangeMe123!
STAFF_SEED_PASSWORD=StaffChangeMe123!
```

### 2. Frontend (`frontend/.env`)

Optional (Vite dev proxy forwards `/api` to `http://localhost:5000` automatically):

```env
VITE_API_BASE_URL=http://localhost:5000/api
```

## Installation & Running Locally

### Install dependencies

```bash
cd backend && npm install
cd ../frontend && npm install
```

### Seed initial Super Admin and Staff accounts

```bash
cd backend
npm run seed
```

This creates the initial Super Admin (`ADMIN_SEED_EMAIL`) and two default active Staff accounts (`staff1@docvault.local`, `staff2@docvault.local`) configured via `backend/.env`. Every PDF uploaded by Super Admin (editable AcroForm or flat/scanned PDF with overlay mode) is automatically assigned to every active staff member by default (unless unchecked in the upload modal).

### Start Development Servers

Terminal 1 (Backend API):
```bash
cd backend
npm run dev
```

Terminal 2 (Frontend UI):
```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` and log in with the seeded Super Admin credentials configured in `backend/.env`.

## Testing & Verification

### Backend Integration & PDF Round-Trip Tests

```bash
cd backend
npm test
```

### Frontend Production Build

```bash
cd frontend
npm run build
```

## Production Deployment Notes

1. Set `NODE_ENV=production`, a strong `JWT_SECRET`, and `CLIENT_URL` to your HTTPS frontend origin (comma-separated if multiple origins).
2. **PDF Storage Driver (`STORAGE_DRIVER`)**:
   - **`local`** (default outside Vercel): Stores PDFs privately in `backend/uploads/` (or `UPLOADS_DIR` on a mounted persistent volume). Never expose uploads as a public static directory; all PDF access flows through `GET /api/documents/:id/pdf` with JWT + role/ownership verification. If a file is absent on local disk, `readPrivateFile` also checks MongoDB GridFS as a read fallback.
   - **`gridfs`** (auto-selected on Vercel when `VERCEL` is set, or via `STORAGE_DRIVER=gridfs`): Stores PDFs in MongoDB GridFS (`pdfFiles` bucket) using your existing `MONGODB_URI`, so no writable disk is required. Note that Vercel Serverless Functions impose a ~4.5 MB request/response payload limit.
   - **Migrating Existing Local PDFs to GridFS**: If you previously uploaded PDFs locally (`STORAGE_DRIVER=local`) and later deploy the backend to Vercel sharing the same MongoDB database, run `npm run migrate:gridfs` inside `backend/` to copy any local `backend/uploads/` PDFs into MongoDB GridFS (`pdfFiles` bucket).
3. **Deploying on Vercel**:
   - **Frontend (`frontend/`)**: Root Directory `frontend`, Framework `Vite`, Build Command `npm run build`, Output Directory `dist`, and `VITE_API_BASE_URL=https://<your-backend-domain>/api`. `frontend/vercel.json` handles React Router SPA rewrites.
   - **Backend (`backend/`)**: Root Directory `backend`, Framework `Express`. Set `MONGODB_URI` (with MongoDB Atlas Network Access allowing Vercel IPs), `JWT_SECRET`, `CLIENT_URL`, and `AUTO_SEED_ADMIN=true` for initial seeding (disable after first login). For PDFs larger than 4.5 MB, host `backend/` on a persistent Node service (Render, Railway, Fly.io, or VPS) with `STORAGE_DRIVER=local` and a mounted disk.
