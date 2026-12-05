# Use official lightweight Node.js 20 image
FROM node:20-alpine

# Set the working directory inside the container
WORKDIR /app

# Copy dependency manifests first to take advantage of Docker layer caching
COPY package*.json ./

# Install only production dependencies
RUN npm install --omit=dev

# Copy application source code and set ownership to non-root user
COPY --chown=node:node . .

# Run as the built-in non-root "node" user for better security
USER node

# Document the port the Express server listens on
EXPOSE 8080

# Start the backend server
CMD ["node", "server.js"]
