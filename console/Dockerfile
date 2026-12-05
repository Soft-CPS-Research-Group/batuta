FROM python:3.11-slim
WORKDIR /app
COPY console/server.py ./
COPY console/static/ ./static/
COPY docs/images/batuta-logo-maestro.png ./static/
USER 65534:65534
EXPOSE 8080
CMD ["python", "-u", "server.py"]
