#!/bin/bash
set -e

# Variables
BUCKET="task-manager-backups-arslan"
REGION="ap-south-1"
SECRET_ID="task-manager-secrets"
BACKUP_DIR="/var/backups/mongo"
STAMP=$(date +%Y-%m-%d_%H-%M)
FILE="$BACKUP_DIR/task-manager_$STAMP.archive.gz"

echo "Starting MongoDB backup at $STAMP ..."
mkdir -p "$BACKUP_DIR"

# Read MongoDB credentials from Secrets Manager
SECRET=$(aws secretsmanager get-secret-value --secret-id $SECRET_ID --region $REGION --query SecretString --output text)
MONGO_USER=$(echo "$SECRET" | jq -r .MONGO_USER)
MONGO_PASSWORD=$(echo "$SECRET" | jq -r .MONGO_PASSWORD)

# Dump the database from the mongo container into one compressed file
if ! docker exec -e U="$MONGO_USER" -e P="$MONGO_PASSWORD" mongo sh -c 'mongodump --username "$U" --password "$P" --authenticationDatabase admin --db task-manager --archive --gzip' > "$FILE"; then
  rm -f "$FILE"
  echo "Backup failed: mongodump returned an error."
  exit 1
fi

if [ ! -s "$FILE" ]; then
  rm -f "$FILE"
  echo "Backup failed: the backup file is empty."
  exit 1
fi

# Upload to S3
aws s3 cp "$FILE" "s3://$BUCKET/mongo/$(basename "$FILE")" --region $REGION

# Keep only the last 3 days of backups on the server (S3 keeps the rest)
find "$BACKUP_DIR" -name "*.archive.gz" -mtime +3 -delete

echo "Backup finished: $FILE"