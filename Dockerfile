FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl python3 python3-venv && rm -rf /var/lib/apt/lists/*
COPY . .
RUN python3 -m venv /opt/agentsphere-python
ENV PATH="/opt/agentsphere-python/bin:${PATH}"
RUN pip install --no-cache-dir ./services/knowledge-pipeline ./services/ai-gateway
RUN npm ci && npm run db:generate && npm run build
CMD ["npm", "run", "start", "--workspace=@agentsphere/api"]
