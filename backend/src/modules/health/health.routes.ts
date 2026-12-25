import { Router } from 'express';
import { handleLiveness, handleReadiness } from './health.controller.js';

export const healthRouter = Router();

healthRouter.get('/', handleReadiness);
healthRouter.get('/live', handleLiveness);
healthRouter.get('/ready', handleReadiness);
