# Task Manager: a three-tier app on AWS with a full CI/CD pipeline

A simple task manager (React + Node.js + MongoDB) that I deployed the way a real company would: custom VPC, private server, load balancer, CDN, automated pipeline, secrets management, backups and monitoring.

The app is small on purpose. **The project is about the DevOps setup around it.**

![App running on CloudFront](docs/screenshots/app-cloudfront-tasks.png)

---

## Table of contents

1. [What this project shows](#1-what-this-project-shows)
2. [Architecture](#2-architecture)
3. [Tech stack](#3-tech-stack)
4. [Networking (VPC)](#4-networking-vpc)
5. [Frontend: S3 and CloudFront](#5-frontend-s3-and-cloudfront)
6. [Backend: private EC2 and ALB](#6-backend-private-ec2-and-alb)
7. [Security](#7-security)
8. [CI/CD pipeline](#8-cicd-pipeline)
9. [Database and backups](#9-database-and-backups)
10. [Monitoring](#10-monitoring)
11. [Problems I faced and how I fixed them](#11-problems-i-faced-and-how-i-fixed-them)
12. [Future improvements](#12-future-improvements)
13. [Repository structure](#13-repository-structure)
14. [How to run it locally](#14-how-to-run-it-locally)

---

## 1. What this project shows

- A **custom VPC** with public and private subnets, Internet Gateway, NAT Gateway and route tables
- The **backend and database run on an EC2 instance in a private subnet** (no public IP)
- An **Application Load Balancer** in the public subnets sends traffic to the backend
- The **React frontend is served from S3 through CloudFront**, and CloudFront also forwards `/api/*` to the ALB
- **Push to GitHub, then CodeBuild builds, tests and deploys automatically**, using `buildspec.yml` and shell scripts
- **Docker images are stored in ECR**, one version per build
- **Passwords live in AWS Secrets Manager**, not in code
- **Nightly MongoDB backups** go to S3 through cron
- **Prometheus, Grafana, Node Exporter and cAdvisor** monitor the server and every container

---

## 2. Architecture

![Architecture diagram](docs/architecture-diagram.png)

<details>
<summary>Simplified text-based diagram (Mermaid)</summary>

```mermaid
flowchart TD
    U([User / Browser]) --> CF[CloudFront]
    CF -- "/* (static files)" --> S3[(S3 bucket<br/>React build)]
    CF -- "/api/*" --> ALB[Application Load Balancer<br/>public subnets]

    subgraph VPC["VPC 10.0.0.0/16"]
        ALB -- "port 8080" --> EC2
        subgraph PRIV["Private subnet"]
            EC2["EC2 (Ubuntu)<br/>Docker: backend + MongoDB<br/>+ monitoring stack"]
        end
        NAT[NAT Gateway] --- EC2
    end

    ALB -- "port 3000 (my IP only)" --> G[Grafana]

    DEV([Developer]) -- git push --> GH[GitHub]
    GH -- webhook --> CB[CodeBuild]
    CB -- "npm build + sync" --> S3
    CB -- "invalidate cache" --> CF
    CB -- "docker push" --> ECR[(ECR)]
    CB -- "SSM Run Command" --> EC2
    EC2 -- "docker pull" --> ECR
    EC2 -- "read DB credentials" --> SM[Secrets Manager]
    EC2 -- "nightly mongodump" --> BK[(S3 backup bucket)]
```

</details>

### How a request flows

1. The user opens the CloudFront URL and gets the React app from **S3**.
2. When the app calls `/api/...`, CloudFront sees the `/api/*` path and forwards it to the **ALB** (caching is disabled for this path).
3. The ALB forwards the request to the backend container on the **private EC2** instance.
4. The backend reads and writes **MongoDB** on the same server (only reachable from localhost).
5. The response goes back the same way.

### How a deployment flows

1. I `git push` to GitHub.
2. The GitHub webhook starts **CodeBuild**.
3. CodeBuild builds the frontend and syncs it to S3, then invalidates CloudFront.
4. CodeBuild builds the backend Docker image and pushes it to **ECR** as `build-<number>`.
5. CodeBuild uploads a small deploy bundle (`deploy.sh`, `validate.sh`, `image.env`) to S3.
6. CodeBuild uses **SSM Run Command** to tell the server to download the bundle and run `deploy.sh`, then `validate.sh`.
7. `validate.sh` calls `/api/health`. If it fails, the build fails.

---

## 3. Tech stack

| Layer | Technology |
|---|---|
| Frontend | React (Vite) |
| Backend | Node.js 22, Express 5 (helmet, rate limiting, CORS) |
| Database | MongoDB 7 with authentication |
| Containers | Docker, multi-stage Dockerfiles |
| Web server (local compose) | Nginx |
| Networking | VPC, subnets, IGW, NAT Gateway, route tables, security groups |
| Compute | EC2 (Ubuntu) in a private subnet |
| Load balancing | Application Load Balancer |
| Static hosting and CDN | S3 + CloudFront (Origin Access Control) |
| Registry | ECR |
| CI/CD | CodeBuild, GitHub webhook, shell scripts, SSM Run Command |
| Secrets | AWS Secrets Manager |
| Backups | mongodump, cron, S3 |
| Monitoring | Prometheus, Grafana, Node Exporter, cAdvisor |
| Access | IAM roles (least privilege), SSM Session Manager, bastion security group |

---

## 4. Networking (VPC)

One VPC (`10.0.0.0/16`) with two public and two private subnets spread over two Availability Zones.

| Subnet | CIDR | AZ | Type |
|---|---|---|---|
| task-manager-public-subnet-1 | 10.0.1.0/24 | ap-south-1a | Public |
| task-manager-public-subnet-2 | 10.0.2.0/24 | ap-south-1b | Public |
| task-manager-private-subnet-1 | 10.0.11.0/24 | ap-south-1a | Private |
| task-manager-private-subnet-2 | 10.0.12.0/24 | ap-south-1b | Private |

- **Public route table** sends internet traffic to the Internet Gateway.
- **Private route table** sends internet traffic to the NAT Gateway, so the private server can pull Docker images and updates, but nobody on the internet can reach it directly.

![VPC resource map](docs/screenshots/vpc-resource-map.png)

---

## 5. Frontend: S3 and CloudFront

- The React app is built with `npm run build` and uploaded to a **private S3 bucket**.
- CloudFront reads the bucket through **Origin Access Control**, so the bucket is not public.
- CloudFront has **two origins** and **two behaviors**:

| Path | Origin | Caching |
|---|---|---|
| `/api/*` | Application Load Balancer | Disabled |
| Default `*` | S3 bucket | Optimized |

![CloudFront origins](docs/screenshots/cloudfront-origin.png)
![CloudFront behaviors](docs/screenshots/cloudfront-behavior.png)

The health endpoint works through CloudFront, which proves the whole chain (CloudFront → ALB → EC2 → backend → MongoDB):

![API health through CloudFront](docs/screenshots/api-health-healthy.png)

---

## 6. Backend: private EC2 and ALB

- The backend server is an **EC2 instance in a private subnet**, with **no public IP**, **IMDSv2 required** and an IAM role attached.
- The **ALB** has two listeners:

| Listener | Target group | Purpose |
|---|---|---|
| HTTP :80 | task-manager-targetGroup | Backend API |
| HTTP :3000 | grafana-monitoring-tg | Grafana dashboard (my IP only) |

![EC2 in private subnet](docs/screenshots/ec2-private-instance.png)
![ALB listeners](docs/screenshots/alb-listeners.png)

The server runs the backend, MongoDB and the monitoring stack as Docker containers. The running backend image is the exact build that CodeBuild pushed (`build-14` here), and the deploy files are on the server:

![Containers and deploy files on the server](docs/screenshots/server-containers-and-deploy-files.png)

The server is managed through **Systems Manager** (no need to open SSH to the world):

![SSM Fleet Manager shows the instance online](docs/screenshots/ssm-fleet-manager-online.png)

---

## 7. Security

### Security groups (traffic only flows where it should)

| Security group | Rule | Source |
|---|---|---|
| ALB | HTTP 80 | Anywhere |
| ALB | Custom TCP 3000 (Grafana) | My IP only (/32) |
| EC2 instance | 8080 (backend) | ALB security group only |
| EC2 instance | 3000 (Grafana) | ALB security group only |
| EC2 instance | SSH 22 | Bastion security group only |

![ALB security group](docs/screenshots/security-groups-rules-alb.png)
![Instance security group](docs/screenshots/security-groups-rules-instance.png)

### Secrets Manager

MongoDB username and password are stored in the secret `task-manager-secrets`. They are **never in the repo**. The deploy script reads them at deploy time, and the backup script reads them at backup time.

![Secrets Manager](docs/screenshots/secrets-manager-keys.png)

### IAM (separate roles, minimum access)

- **CodeBuild role**: one inline policy (`task-manager-pipeline-access`) that allows only what the pipeline needs: logs, ECR push, S3 on two buckets, CloudFront invalidation, and SSM Run Command on this one instance.
- **EC2 role**: pull from ECR, read the secret, SSM agent access, and write to the backup bucket.

![CodeBuild role](docs/screenshots/iam-codebuild-policy.png)
![EC2 role](docs/screenshots/iam-ec2-role-policies.png)

---

## 8. CI/CD pipeline

**Trigger:** every push to `main` starts a build through a GitHub webhook.

![A commit on GitHub](docs/screenshots/github-push.png)
![The build started automatically and succeeded](docs/screenshots/auto-build-started.png)

### What `buildspec.yml` does

| Phase | What happens |
|---|---|
| install | Node 22 |
| pre_build | Log in to ECR, set the image tag `build-<number>` |
| build | `npm ci` and `npm run build`, `aws s3 sync` to the frontend bucket, CloudFront invalidation, `docker build` and push of the backend image, package and upload the deploy bundle |
| post_build | `aws ssm send-command` runs `deploy.sh` and `validate.sh` on the server, then waits and fails the build if the server reports an error |

### What the shell scripts do

- **`deploy.sh`**: logs in to ECR, pulls the new image, reads DB credentials from Secrets Manager, starts MongoDB (first time only), replaces the backend container, cleans old images.
- **`validate.sh`**: calls `http://localhost:8080/api/health` up to 12 times (5 seconds apart) and exits with an error if the app never becomes healthy.

### Versioned images in ECR

Every build produces an image tagged `build-<number>`, so any version can be rolled back to.

![ECR images](docs/screenshots/ecr-image-tags.png)
![CodeBuild project](docs/screenshots/task-manager-build.png)

### Repository

![GitHub repo](docs/screenshots/github-repo-files.png)

> **Note on CodeDeploy:** the project includes an `appspec.yml` with `AfterInstall` and `ValidateService` hooks. My account's CodeDeploy service was not activated (`SubscriptionRequiredException`, support case opened), so the deployment is done with **SSM Run Command** instead. The same `deploy.sh` and `validate.sh` scripts work with both.

---

## 9. Database and backups

MongoDB 7 runs in a container with authentication enabled. Its port is bound to `127.0.0.1` only, so it cannot be reached from outside the server.

Data saved from the UI is visible in the database:

![Tasks in MongoDB](docs/screenshots/mongodb-tasks-data.png)

### Nightly backup

`backup.sh` runs every day at 02:00 (server time, UTC) through cron:

1. Reads the DB credentials from Secrets Manager
2. Runs `mongodump` inside the MongoDB container (compressed archive)
3. Uploads the file to an S3 backup bucket
4. Deletes local backup files older than 3 days

![Cron job and backup log](docs/screenshots/cron-and-backup-log.png)
![Backups in S3](docs/screenshots/s3-backup-bucket.png)

---

## 10. Monitoring

Prometheus, Grafana, Node Exporter and cAdvisor run as containers on the same server.

| Tool | Job |
|---|---|
| Node Exporter | Server metrics (CPU, RAM, disk, network) |
| cAdvisor | Per-container metrics |
| Prometheus | Collects and stores the metrics |
| Grafana | Dashboards (reached through the ALB on port 3000, my IP only) |

![Node Exporter dashboard](docs/screenshots/grafana-node-exporter.png)
![Container dashboard (cAdvisor)](docs/screenshots/grafana-cadvisor.png)

---

## 11. Problems I faced and how I fixed them

| Problem | Fix |
|---|---|
| Docker Desktop would not install on my PC | Tested on an EC2 instance instead |
| App not opening on EC2 | Opened port 80 in the security group |
| Docker Hub `429 Too Many Requests` in CodeBuild | Switched base images to the `public.ecr.aws` mirror |
| CodeBuild `AccessDenied` on S3 and Secrets Manager | Rebuilt the role as one clear inline policy with the exact resources |
| CodeDeploy `SubscriptionRequiredException` | Opened a support case and moved deployment to SSM Run Command |
| Instance not showing in Systems Manager | Attached `AmazonSSMManagedInstanceCore` and restarted the SSM agent |
| `ssm:SendCommand` denied for CodeBuild | Added a scoped statement for this instance and `AWS-RunShellScript` |
| Shell scripts failing because of Windows line endings | Added `.gitattributes` (`*.sh text eol=lf`) |
| Backup bucket `NoSuchBucket` | Created the bucket and fixed the name in the script and IAM policy |
| cAdvisor dashboard empty (new Docker version) | Set `min-api-version` in `/etc/docker/daemon.json` and restarted Docker |

---

## 12. Future improvements

- **HTTPS everywhere**: a domain and an ACM certificate (CloudFront to ALB is currently HTTP)
- **Lock the ALB to CloudFront only** using the CloudFront managed prefix list, so the API cannot be called directly
- **Tighten the EC2 role**: replace broad managed policies with access to only the one secret and the specific buckets
- **Switch to CodeDeploy** once the service is activated (`appspec.yml` is ready)
- **Run MongoDB on its own private instance** or a replica set, and test restores on a schedule
- **Alerts** from Grafana or CloudWatch (CPU, disk, container down)
- **Infrastructure as code** (Terraform) for the whole setup

---

## 13. Repository structure

```
task-manager/
├── backend/            # Node.js + Express API (Dockerfile inside)
├── frontend/           # React (Vite) app (Dockerfile + Nginx config inside)
├── load_test/          # Simple load test
├── monitoring/         # Prometheus, Grafana and exporters compose files
├── backup.sh           # MongoDB backup to S3 (installed on the server)
├── buildspec.yml       # CodeBuild pipeline
├── buildspec-old.yml   # Earlier version meant for CodeDeploy, kept for reference
├── appspec.yml         # CodeDeploy hooks (ready for when the service is active)
├── deploy.sh           # Deploys the new backend image on the server
├── validate.sh         # Health check after deployment
├── docker-compose.yml  # Local run: frontend (Nginx) + backend + MongoDB
└── .gitattributes      # Forces LF line endings for shell scripts
```

---

## 14. How to run it locally

```bash
git clone https://github.com/ArslanNagori/task-manager.git
cd task-manager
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


## Author

**Arslan Nagori** — [GitHub](https://github.com/ArslanNagori)

Built as a hands-on DevOps project to practice real deployment patterns on AWS.