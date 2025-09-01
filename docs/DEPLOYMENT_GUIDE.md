# Deployment Guide

## Local Development Setup

### Prerequisites
- Node.js 18+
- Docker and Docker Compose
- PostgreSQL 15+
- Redis 7+
- RabbitMQ 3+
- Apache Kafka
- MongoDB 7+

### Quick Start

1. **Clone and setup:**
```bash
npm install
cp .env.example .env
# Edit .env with your configuration
```

2. **Start infrastructure services:**
```bash
docker-compose up -d postgres redis mongodb kafka zookeeper rabbitmq
```

3. **Initialize database:**
```bash
psql -h localhost -U postgres -d twitter_social -f database/schema.sql
```

4. **Start services:**
```bash
# Start all services in separate terminals
npm run start:user
npm run start:tweet
npm run start:timeline
npm run start:notification
npm run start:analytics
npm run start:media
npm run start  # API Gateway
```

## Production Deployment

### Kubernetes Deployment

1. **Create namespace:**
```bash
kubectl apply -f kubernetes/namespace.yaml
```

2. **Deploy configuration:**
```bash
kubectl apply -f kubernetes/configmap.yaml
kubectl apply -f kubernetes/secrets.yaml
```

3. **Deploy infrastructure:**
```bash
kubectl apply -f kubernetes/postgres-deployment.yaml
kubectl apply -f kubernetes/redis-deployment.yaml
kubectl apply -f kubernetes/mongodb-deployment.yaml
kubectl apply -f kubernetes/kafka-deployment.yaml
kubectl apply -f kubernetes/rabbitmq-deployment.yaml
```

4. **Deploy services:**
```bash
kubectl apply -f kubernetes/gateway-deployment.yaml
kubectl apply -f kubernetes/user-service-deployment.yaml
kubectl apply -f kubernetes/tweet-service-deployment.yaml
kubectl apply -f kubernetes/timeline-service-deployment.yaml
kubectl apply -f kubernetes/notification-service-deployment.yaml
kubectl apply -f kubernetes/analytics-service-deployment.yaml
kubectl apply -f kubernetes/media-service-deployment.yaml
```

### Monitoring Setup

1. **Deploy Prometheus:**
```bash
kubectl apply -f monitoring/prometheus-deployment.yaml
```

2. **Deploy Grafana:**
```bash
kubectl apply -f monitoring/grafana-deployment.yaml
```

3. **Configure dashboards:**
```bash
kubectl apply -f monitoring/dashboards/
```

## Environment Variables

### Required Variables
- `JWT_SECRET`: Strong secret for JWT signing
- `POSTGRES_*`: Database connection details
- `REDIS_URL`: Redis connection string
- `MONGODB_URI`: MongoDB connection string
- `RABBITMQ_URL`: RabbitMQ connection string
- `KAFKA_BROKERS`: Kafka broker list

### Optional Variables
- `LOG_LEVEL`: Logging level (debug, info, warn, error)
- `NODE_ENV`: Environment (development, staging, production)
- `CLOUDINARY_*`: Media storage configuration

## Health Checks

All services expose health check endpoints:
- `/health`: Basic health status
- `/metrics`: Prometheus metrics
- `/ready`: Readiness probe for Kubernetes

## Scaling Guidelines

### Horizontal Pod Autoscaling (HPA)
- **CPU Target**: 70% utilization
- **Memory Target**: 80% utilization
- **Min Replicas**: 3 per service
- **Max Replicas**: 10 per service

### Database Scaling
- **Read Replicas**: Scale read operations
- **Connection Pooling**: Optimize connection usage
- **Sharding**: User-based sharding for extreme scale

## Security Checklist

- [ ] JWT secrets configured
- [ ] Database credentials secured
- [ ] TLS certificates installed
- [ ] Rate limiting configured
- [ ] CORS policies set
- [ ] Input validation enabled
- [ ] Audit logging active

## Troubleshooting

### Common Issues

**Service Discovery:**
- Verify service URLs in environment variables
- Check network connectivity between services

**Database Connection:**
- Verify database credentials
- Check connection pool configuration
- Monitor active connections

**Message Queue:**
- Check RabbitMQ/Kafka connectivity
- Monitor queue depths
- Verify consumer group configuration

**Performance Issues:**
- Check Redis cache hit rates
- Monitor database query performance
- Analyze service response times

### Debugging Commands

```bash
# Check service logs
kubectl logs -f deployment/gateway-deployment -n twitter-backend

# Check service health
curl http://localhost:3000/health

# Monitor resource usage
kubectl top pods -n twitter-backend

# Check database connectivity
psql -h localhost -U postgres -d twitter_social -c "SELECT version();"
```

## Performance Tuning

### Database Optimization
- Regular VACUUM and ANALYZE operations
- Index monitoring and optimization
- Query performance analysis
- Connection pool tuning

### Cache Optimization
- Cache hit rate monitoring
- TTL optimization based on usage patterns
- Cache warming strategies
- Memory usage optimization

### Service Optimization
- CPU and memory profiling
- Response time optimization
- Garbage collection tuning
- Connection reuse optimization

This deployment guide ensures a smooth transition from development to production with comprehensive monitoring and scaling capabilities.