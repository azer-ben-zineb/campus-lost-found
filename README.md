# Campus Lost & Found

A simple full-stack Lost & Found web application for a university campus, designed to be containerized with Docker and deployed on Kubernetes.

## Architecture

```
+-----------+        HTTP (:80)        +--------------------+        HTTP (:8080)        +---------------------+        TCP (:5432)        +----------------+
|  Browser  |  --------------------->  |  Frontend (nginx)  |  ----------------------->  |  Backend (Node.js)  |  ---------------------->  |   PostgreSQL   |
+-----------+   Static files & /api/*  +--------------------+    Proxy /api/* & /health  +---------------------+     pg (SQL queries)      +----------------+
                                        Service: frontend                                 Service: backend                                  Service: database
```

- **Frontend**: Plain HTML, CSS, and vanilla JavaScript served by `nginx`. Proxies `/api/*` and `/health` requests to `http://backend:8080`.
- **Backend**: Node.js + Express REST API on port `8080`. Automatically creates the `items` table on startup and inserts 6 sample items if the table is empty.
- **Database**: Official `postgres` image storing reported lost and found items.

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/items` | List items (newest first). Optional query params: `type`, `category`, `location`, `status`, `search` |
| `GET` | `/api/items/:id` | Get a single item by ID |
| `POST` | `/api/items` | Create an item (`type`, `title`, `location`, `contact_info` required) |
| `PUT` | `/api/items/:id/resolve` | Mark an item as `resolved` |
| `DELETE` | `/api/items/:id` | Delete an item |
| `GET` | `/api/stats` | Get counts of `lost`, `found`, `resolved`, and `total` items |
| `GET` | `/health` | Health check returning `{"status":"ok"}` |

## Backend Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `8080` | Port the Express server listens on |
| `DB_HOST` | `database` | PostgreSQL hostname |
| `DB_PORT` | `5432` | PostgreSQL port |
| `DB_USER` | `postgres` | PostgreSQL username |
| `DB_PASSWORD` | `postgres` | PostgreSQL password |
| `DB_NAME` | `lostfound` | PostgreSQL database name |

> **Seed Data**: On startup, after connecting to PostgreSQL and running `CREATE TABLE IF NOT EXISTS items`, the backend checks if the `items` table is empty. If it has 0 rows, it inserts 6 sample campus items automatically.

## Build and Push Images to Docker Hub

Replace `USERNAME` with your Docker Hub username:

```bash
# 1. Log in to Docker Hub
docker login

# 2. Build both images
docker build -t USERNAME/lostfound-backend:1.0 ./backend
docker build -t USERNAME/lostfound-frontend:1.0 ./frontend

# 3. Push both images to Docker Hub
docker push USERNAME/lostfound-backend:1.0
docker push USERNAME/lostfound-frontend:1.0
```

## Test Locally with Docker (Without Kubernetes)

You can test the full 3-container stack locally on a shared Docker bridge network:

```bash
# 1. Create a Docker network so containers can reach each other by name
docker network create lostfound-net

# 2. Start PostgreSQL (container name MUST be "database" to match DB_HOST)
docker run -d \
  --name database \
  --network lostfound-net \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=lostfound \
  postgres:16-alpine

# 3. Start the Backend (container name MUST be "backend" to match nginx.conf)
docker run -d \
  --name backend \
  --network lostfound-net \
  -e DB_HOST=database \
  -e DB_PORT=5432 \
  -e DB_USER=postgres \
  -e DB_PASSWORD=postgres \
  -e DB_NAME=lostfound \
  USERNAME/lostfound-backend:1.0

# 4. Start the Frontend and expose port 8081 -> 80
docker run -d \
  --name frontend \
  --network lostfound-net \
  -p 8081:80 \
  USERNAME/lostfound-frontend:1.0
```

Open `http://localhost:8081` in your browser.

To clean up the local test containers:

```bash
docker rm -f frontend backend database
docker network rm lostfound-net
```

## Kubernetes Deployment Note

When deploying to Kubernetes later:
- The PostgreSQL Service **must be named `database`** (matching `DB_HOST=database` in the backend).
- The Backend Service **must be named `backend`** (matching `proxy_pass http://backend:8080;` in `frontend/nginx.conf`).
- Configure liveness/readiness probes on the backend using `GET /health` on port `8080`.
# campus-lost-found
