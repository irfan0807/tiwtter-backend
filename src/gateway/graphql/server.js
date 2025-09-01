import { ApolloServer } from 'apollo-server-express';
import { typeDefs } from './schema.js';
import { resolvers } from './resolvers.js';
import { authenticateRequest } from '../../shared/auth.js';
import logger from '../../shared/logger.js';

const server = new ApolloServer({
  typeDefs,
  resolvers,
  context: ({ req }) => {
    // Extract user from JWT token
    let user = null;
    try {
      const token = req.headers.authorization?.replace('Bearer ', '');
      if (token) {
        user = verifyToken(token);
      }
    } catch (error) {
      logger.warn('GraphQL authentication failed:', error.message);
    }
    
    return {
      user,
      req
    };
  },
  formatError: (error) => {
    logger.error('GraphQL error:', error);
    return {
      message: error.message,
      code: error.extensions?.code || 'INTERNAL_ERROR',
      path: error.path
    };
  },
  introspection: process.env.NODE_ENV !== 'production',
  playground: process.env.NODE_ENV !== 'production'
});

export default server;