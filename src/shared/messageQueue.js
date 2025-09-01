import amqp from 'amqplib';
import { Kafka } from 'kafkajs';
import logger from './logger.js';

// RabbitMQ connection
let rabbitmqConnection = null;
let rabbitmqChannel = null;

export const connectRabbitMQ = async () => {
  try {
    rabbitmqConnection = await amqp.connect(process.env.RABBITMQ_URL);
    rabbitmqChannel = await rabbitmqConnection.createChannel();
    
    // Declare exchanges and queues
    await rabbitmqChannel.assertExchange('user.events', 'topic', { durable: true });
    await rabbitmqChannel.assertExchange('tweet.events', 'topic', { durable: true });
    await rabbitmqChannel.assertExchange('notification.events', 'topic', { durable: true });
    
    logger.info('RabbitMQ connected successfully');
    return rabbitmqChannel;
  } catch (error) {
    logger.error('RabbitMQ connection failed:', error);
    throw error;
  }
};

export const publishMessage = async (exchange, routingKey, message) => {
  try {
    if (!rabbitmqChannel) await connectRabbitMQ();
    
    const messageBuffer = Buffer.from(JSON.stringify(message));
    await rabbitmqChannel.publish(exchange, routingKey, messageBuffer, {
      persistent: true,
      timestamp: Date.now()
    });
    
    logger.info(`Message published to ${exchange}:${routingKey}`);
  } catch (error) {
    logger.error('Failed to publish message:', error);
    throw error;
  }
};

// Kafka configuration
export const kafka = new Kafka({
  clientId: 'twitter-backend',
  brokers: process.env.KAFKA_BROKERS.split(','),
  retry: {
    initialRetryTime: 100,
    retries: 8
  }
});

export const kafkaProducer = kafka.producer({
  maxInFlightRequests: 1,
  idempotent: true,
  transactionTimeout: 30000
});

export const kafkaConsumer = kafka.consumer({
  groupId: 'twitter-backend-group'
});

export const initializeKafka = async () => {
  try {
    await kafkaProducer.connect();
    await kafkaConsumer.connect();
    logger.info('Kafka connected successfully');
  } catch (error) {
    logger.error('Kafka connection failed:', error);
    throw error;
  }
};