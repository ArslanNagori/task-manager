# Use the official Node.js 22 image as a base image
FROM public.ecr.aws/docker/library/node:22-alpine

# Set the working directory in the container
WORKDIR /app

# Copy the package.json and package-lock.json files to the container
COPY package*.json ./

# Install the application's dependencies inside the container
RUN npm ci --omit=dev

# Copy the rest of the application code to the container
COPY . .

# Set the environment variable for production
ENV NODE_ENV=production

# Switch to the non-root user
USER node

# Expose the port the app runs on
EXPOSE 8080

# Specify the command to run when the container starts
CMD ["node", "index.js"]
