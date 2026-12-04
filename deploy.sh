#!/bin/bash
set -e

# Variables
APP_NAME="task-manager-backend"
REGION="ap-south-1"
SECRET_ID="task-manager-secrets"

echo "Deploying $APP_NAME ..."

# Go to the folder where CodeDeploy unpacked the package (image.env is here)
cd "$(dirname "$0")"
source image.env

# Login to ECR and pull the new image
aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin ${IMAGE_URI%%/*}
docker pull $IMAGE_URI

# Read MongoDB credentials from Secrets Manager
SECRET=$(aws secretsmanager get-secret-value --secret-id $SECRET_ID --region $REGION --query SecretString --output text)
MONGO_USER=$(echo "$SECRET" | jq -r .MONGO_USER)
MONGO_PASSWORD=$(echo "$SECRET" | jq -r .MONGO_PASSWORD)

# Start MongoDB once (data stays in the mongo_data volume)
if ! docker ps -a --format '{{.Names}}' | grep -qx mongo; then
  docker run -d --name mongo --restart unless-stopped \
    -p 127.0.0.1:27017:27017 \
    -v mongo_data:/data/db \
    -e MONGO_INITDB_ROOT_USERNAME="$MONGO_USER" \
    -e MONGO_INITDB_ROOT_PASSWORD="$MONGO_PASSWORD" \
    mongo:7
  sleep 15
else
  docker start mongo >/dev/null 2>&1 || true
fi

# Restart the app container
docker rm -f $APP_NAME || true
docker run -d --name $APP_NAME --restart unless-stopped --network host \
  --log-opt max-size=10m --log-opt max-file=3 \
  -e PORT=8080 \
  -e MONGO_URI="mongodb://$MONGO_USER:$MONGO_PASSWORD@127.0.0.1:27017/task-manager?authSource=admin" \
  $IMAGE_URI

# Remove old unused images
docker image prune -f

echo "$APP_NAME deployed. Health check runs in the ValidateService hook."