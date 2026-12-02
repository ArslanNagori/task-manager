# Use the official Node.js 22 Alpine image as a build stage
FROM node:22-alpine AS build

# Set the working directory in the container
WORKDIR /app

# Copy the package.json and package-lock.json files to the container
COPY package*.json ./

# Install the application's dependencies inside the container
RUN npm ci

# Copy the rest of the application code to the container
COPY . .

# Build the application for production
RUN npm run build

# Use the official Nginx 1.27 Alpine image as a base image for serving the app
FROM nginx:1.27-alpine

# Copy the Nginx configuration file to the container
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy the built application from the build stage to the Nginx html directory
COPY --from=build /app/dist /usr/share/nginx/html

# Expose port 80 to the outside world
EXPOSE 80

# Specify the command to run when the container starts
CMD ["nginx", "-g", "daemon off;"]
