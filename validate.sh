#!/bin/bash

# Wait up to 60 seconds for the backend to become healthy
for i in $(seq 1 12); do
  if curl -fs http://localhost:8080/api/health; then
    echo "Backend is healthy."
    exit 0
  fi
  echo "Waiting for the backend... ($i/12)"
  sleep 5
done

echo "Health check failed."
exit 1