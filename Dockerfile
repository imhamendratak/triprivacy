FROM mcr.microsoft.com/playwright:v1.63.0-noble
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . .
RUN mkdir -p /data && chown pwuser /data
USER pwuser
ENV DATA_DIR=/data PORT=4000
VOLUME /data
EXPOSE 4000
CMD ["npm", "start"]
