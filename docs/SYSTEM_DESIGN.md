# System Design Document

## Architecture Patterns & Design Decisions

### Microservices Architecture

**Decision**: Microservices over monolithic architecture
**Rationale**: 
- Independent deployment and scaling
- Technology diversity per service needs
- Fault isolation and resilience
- Team autonomy and development velocity

### Database Per Service Pattern

Each microservice owns its data:
- **User Service**: PostgreSQL (ACID compliance for user data)
- **Tweet Service**: PostgreSQL (relational data, complex queries)
- **Timeline Service**: Redis (high-performance caching)
- **Notification Service**: PostgreSQL (reliable delivery tracking)
- **Analytics Service**: MongoDB (flexible schema, time-series data)
- **Media Service**: PostgreSQL metadata + Cloud storage

### Communication Patterns

#### Synchronous Communication
- **REST APIs**: Client-to-service communication
- **gRPC**: Service-to-service communication (high performance)
- **GraphQL**: Flexible client queries, data aggregation

#### Asynchronous Communication
- **RabbitMQ**: Reliable message delivery, command processing
- **Apache Kafka**: Event streaming, real-time data processing
- **WebSockets**: Real-time client notifications

### Event-Driven Architecture

**Event Types:**
- **Command Events**: State-changing operations (user.create, tweet.delete)
- **Domain Events**: Business events (user.followed, tweet.liked)
- **Integration Events**: Cross-service communication

**Event Flow Example:**
1. User creates tweet → Tweet Service
2. Tweet Service publishes `tweet.created` event
3. Timeline Service invalidates cache
4. Analytics Service tracks user activity
5. Notification Service notifies followers

## Data Flow Diagrams

### Tweet Creation Flow
```
Client → API Gateway → Tweet Service → Database
                    ↓
              RabbitMQ/Kafka
                    ↓
        Timeline Service (cache invalidation)
        Analytics Service (metrics)
        Notification Service (fan-out)
```

### Timeline Generation Flow
```
Client → API Gateway → Timeline Service
                    ↓
              Check Redis Cache
                    ↓
          Cache Miss → PostgreSQL Query
                    ↓
              Cache Result (5min TTL)
                    ↓
              Return Timeline
```

### Real-time Notification Flow
```
Event Source → RabbitMQ → Notification Service
                        ↓
                   PostgreSQL Storage
                        ↓
                   WebSocket Emit
                        ↓
                   Connected Clients
```

## Scalability Design

### Read vs Write Optimization

**Read-Heavy Operations** (90% of traffic):
- Timeline generation
- User profiles
- Tweet viewing
- Media serving

**Optimization Strategies:**
- Aggressive caching with Redis
- Read replicas for PostgreSQL
- CDN for media content
- Database query optimization

**Write Operations** (10% of traffic):
- Tweet creation
- User registration
- Engagement actions (likes, follows)

**Optimization Strategies:**
- Asynchronous processing
- Batch operations where possible
- Write-through caching
- Event-driven updates

### Horizontal Scaling Strategy

**Stateless Services**: All services are stateless for easy horizontal scaling

**Load Balancing**: 
- Round-robin for general requests
- Consistent hashing for session affinity
- Health check integration

**Auto-scaling Triggers**:
- CPU utilization > 70%
- Memory utilization > 80%
- Request queue depth > 100
- Response time > 500ms

### Database Scaling

**PostgreSQL Scaling**:
- Master-slave replication
- Read replicas for read-heavy workloads
- Connection pooling (PgBouncer)
- Partitioning by date for large tables

**Redis Scaling**:
- Redis Cluster for horizontal scaling
- Memory optimization with appropriate eviction policies
- Replica sets for high availability

**MongoDB Scaling**:
- Sharding for analytics data
- Replica sets for availability
- Time-series collections for metrics

## Data Consistency Strategy

### ACID Transactions
- User registration and profile updates
- Financial transactions (if applicable)
- Critical state changes

### Eventual Consistency
- Timeline updates
- Analytics data
- Social graph propagation
- Notification delivery

### Consistency Patterns

**Strong Consistency**: User authentication, critical user data
**Eventual Consistency**: Social feeds, analytics, recommendations
**Session Consistency**: User-specific data within a session

## Fault Tolerance & Resilience

### Failure Scenarios & Mitigation

**Service Failures**:
- Circuit breaker prevents cascade failures
- Graceful degradation with cached data
- Automatic service restart

**Database Failures**:
- Connection pool exhaustion → Circuit breaker activation
- Master failure → Automatic failover to replica
- Data corruption → Point-in-time recovery

**Network Partitions**:
- Service mesh with retry policies
- Timeout handling with exponential backoff
- Queue-based async communication

**Message Queue Failures**:
- Dead letter queues for failed messages
- Message persistence and durability
- Consumer group rebalancing

### Disaster Recovery

**Backup Strategy**:
- Database: Daily full + hourly incremental backups
- Media: Multi-region replication
- Configuration: Infrastructure as Code (IaC)

**Recovery Procedures**:
- RTO (Recovery Time Objective): 1 hour
- RPO (Recovery Point Objective): 15 minutes
- Automated failover processes
- Regular disaster recovery testing

## Security Design

### Defense in Depth

**Application Layer**:
- Input validation and sanitization
- Output encoding
- Authentication and authorization
- Session management

**Network Layer**:
- TLS encryption
- VPN access for internal services
- Firewall rules
- DDoS protection

**Infrastructure Layer**:
- Container security scanning
- Secrets management
- Network segmentation
- Access logging

### Data Protection

**Encryption**:
- At rest: Database encryption, encrypted file storage
- In transit: TLS 1.3 for all communications
- Application level: Sensitive field encryption

**Access Control**:
- RBAC with principle of least privilege
- API key management
- Service-to-service authentication
- Audit logging for all access

## Performance Characteristics

### Target Performance Metrics

**Response Times** (95th percentile):
- Authentication: < 100ms
- Tweet creation: < 200ms
- Timeline loading: < 150ms
- User search: < 100ms
- Media upload: < 2000ms

**Throughput**:
- 10,000 concurrent users per service instance
- 1,000 tweets per second (peak)
- 100,000 timeline requests per minute
- 50,000 notification deliveries per minute

**Availability**:
- Service availability: 99.9% (8.76 hours downtime/year)
- Data durability: 99.999999999% (11 9's)
- Mean Time To Recovery (MTTR): < 15 minutes

### Capacity Planning

**Resource Allocation** (per service instance):
- CPU: 2 vCPU
- Memory: 4GB RAM
- Storage: 100GB SSD
- Network: 1Gbps

**Database Resources**:
- PostgreSQL: 16GB RAM, 8 vCPU, 1TB SSD
- Redis: 8GB RAM, 4 vCPU
- MongoDB: 16GB RAM, 8 vCPU, 2TB SSD

## Technology Stack Justification

### Backend Framework: Node.js + Express
- **Pros**: High performance for I/O operations, large ecosystem, JavaScript consistency
- **Cons**: Single-threaded, CPU-intensive operations
- **Alternative Considered**: Go, Python, Java

### Database Choices

**PostgreSQL**:
- ACID compliance for critical data
- Excellent performance for relational queries
- Rich feature set (JSON, full-text search)
- Mature ecosystem and tooling

**Redis**:
- Sub-millisecond latency for caching
- Rich data structures
- Pub/sub capabilities
- High availability with clustering

**MongoDB**:
- Flexible schema for analytics
- Excellent for time-series data
- Horizontal scaling capabilities
- Rich aggregation framework

### Message Queue Selection

**RabbitMQ**:
- Reliable message delivery
- Complex routing capabilities
- Management UI
- Enterprise features

**Apache Kafka**:
- High throughput event streaming
- Durable message storage
- Horizontal scaling
- Real-time processing capabilities

This system design provides a robust, scalable, and maintainable architecture capable of handling millions of users while maintaining high performance and availability standards.