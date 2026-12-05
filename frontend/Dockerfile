# Use official lightweight nginx image
FROM nginx:alpine

# Copy static website files into nginx's default web root
COPY public/ /usr/share/nginx/html

# Replace default nginx config with our reverse-proxy configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Document that nginx listens on port 80
EXPOSE 80
