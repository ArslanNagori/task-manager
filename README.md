# Task Manager — Three-Tier AWS Practice Project

A practical React, Node.js/Express, and MongoDB application designed for AWS deployment practice.

## Architecture

```text
Internet
   |
   v
Frontend container (Nginx)
   | /api/* reverse proxy
   v
Backend container (Node.js / Express)
   |
   v
MongoDB container + Docker volume
```

For local practice, Docker Compose starts all three tiers. The frontend is exposed on port 80, the API on port 8080, and MongoDB data persists in a Docker volume.

## Run locally

Requirements: Docker Desktop and Docker Compose.

```powershell
cd d:\Projects\task-manager
docker compose up --build
```

Open:

- Application: http://localhost
- Backend health: http://localhost:8080/api/health
- API: http://localhost:8080/api/tasks

Stop the stack:

```powershell
docker compose down
```

## Run without Docker

### MongoDB

Start MongoDB locally or use MongoDB Atlas. Set:

```powershell
cd backend
Copy-Item .env.example .env
npm install
npm run dev
```

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:3000. Vite proxies `/api` to `http://localhost:8080`.

## AWS EC2 deployment practice

1. Create an EC2 instance (Ubuntu 24.04 or Amazon Linux 2023) in a public subnet.
2. Create or select a security group:
   - SSH: TCP 22, restricted to your IP.
   - HTTP: TCP 80, from `0.0.0.0/0`.
   - Optional API test access: TCP 8080, restricted to your IP.
3. SSH into the instance and install Docker and Docker Compose.
4. Upload this repository, for example with GitHub:

```bash
git clone <your-repository-url>
cd task-manager
```

5. Start the stack:

```bash
docker compose up -d --build
docker compose ps
```

6. Open `http://<EC2-PUBLIC-IP>`.

This practice setup uses MongoDB inside Docker. For a more production-like AWS setup, replace that container with Amazon DocumentDB or MongoDB Atlas and pass its connection URI as `MONGO_URI`.

## AWS upgrade path

- Put the EC2 instance behind an Application Load Balancer.
- Add HTTPS with ACM and Route 53.
- Run the containers in ECS on Fargate using the same Dockerfiles.
- Store database credentials in AWS Secrets Manager or ECS secrets.
- Store MongoDB data in Amazon EBS or use a managed database.
- Add CloudWatch alarms, container logs, and a `/api/health` target check.

## Load testing

With Locust:

```bash
pip install locust
locust -f load_test/locustfile.py --host http://localhost:8080
```

Open http://localhost:8089 and start a controlled test. Stop the test before pushing traffic to a small EC2 instance.

## Environment variables

### Backend

- `PORT`: API listening port; default `8080`.
- `MONGO_URI`: MongoDB connection URI; required.
- `FRONTEND_ORIGIN`: Allowed CORS origin or comma-separated origins.

### Frontend

The production frontend uses relative `/api` requests and nginx reverse-proxy routing, so no browser-visible API key or secret is required.
hellooo
