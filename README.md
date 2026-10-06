# DuksanBI
덕산약품 BI

Modern full-stack Business Intelligence dashboard and admin panel built with Next.js App Router, React Server Components, Server Actions, TypeScript, Tailwind CSS, Prisma, and Microsoft SQL Server.

## Architecture

- **Web Framework:** Next.js (App Router)
- **UI & Styling:** React, Tailwind CSS
- **ORM:** Prisma
- **Database:** Microsoft SQL Server (Connects directly to the ERP Database, same as DuksanWMS)

### Database Configuration

This project connects to the existing ERP Database (DuksanWMS).
Configure your database connection in the `.env` file at the root of the project:

```env
DATABASE_URL="sqlserver://<HOST>:<PORT>;database=<DB_NAME>;user=<USER>;password=<PASSWORD>;encrypt=true;trustServerCertificate=true"
```

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Generate Prisma Client

```bash
npm run db:generate
```

### 3. Start the Development Server

```bash
npm run dev
```

The application now runs concurrently on two separate ports:
- **User Portal**: Open `http://127.0.0.1:3000` (`/user-login`)
- **Admin Portal**: Open `http://127.0.0.1:3001` (`/login`)
## Project Structure

- `src/app` contains App Router routes, layouts, and server actions.
- `src/components` contains reusable interface components.
- `src/lib/db.ts` owns the Prisma Client singleton to interact with the ERP database.
- `prisma/schema.prisma` defines the SQL Server tables and views models mapped from the ERP system.

## Scripts

```bash
npm run dev          # Start both User and Admin development servers concurrently
npm run dev:user     # Start only the User server (Port 3000)
npm run dev:admin    # Start only the Admin server (Port 3001)
npm run build        # Build for production
npm run start        # Start the production server
npm run lint         # Run ESLint
npm run typecheck    # Run TypeScript compiler check
npm run db:generate  # Generate Prisma client from schema
npm run db:studio    # Open Prisma Studio to inspect records
```

## gitHub
https://github.com/duksan-info/DuksanBI.git
