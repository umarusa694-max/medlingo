import dotenv from 'dotenv';
dotenv.config();

import { createApp } from '../server/app.js';

const app = createApp({ serveClientDist: false });

export default app;
