FROM node:22-slim
WORKDIR /app
COPY package.json server.js ./
COPY server ./server
COPY js ./js
COPY css ./css
COPY index.html ./
ENV NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "server.js"]
