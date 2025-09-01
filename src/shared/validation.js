import Joi from 'joi';

export const userSchemas = {
  register: Joi.object({
    email: Joi.string().email().required(),
    username: Joi.string().alphanum().min(3).max(30).required(),
    password: Joi.string().min(8).required(),
    firstName: Joi.string().min(1).max(50).required(),
    lastName: Joi.string().min(1).max(50).required()
  }),
  
  login: Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required()
  }),
  
  updateProfile: Joi.object({
    firstName: Joi.string().min(1).max(50),
    lastName: Joi.string().min(1).max(50),
    bio: Joi.string().max(160),
    location: Joi.string().max(100),
    website: Joi.string().uri()
  })
};

export const tweetSchemas = {
  create: Joi.object({
    content: Joi.string().min(1).max(280).required(),
    mediaIds: Joi.array().items(Joi.string().uuid()),
    replyToId: Joi.string().uuid(),
    visibility: Joi.string().valid('public', 'followers', 'private').default('public')
  }),
  
  update: Joi.object({
    content: Joi.string().min(1).max(280)
  })
};

export const validateRequest = (schema) => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body);
    
    if (error) {
      return res.status(400).json({
        error: 'Validation failed',
        details: error.details.map(detail => detail.message)
      });
    }
    
    req.validatedData = value;
    next();
  };
};