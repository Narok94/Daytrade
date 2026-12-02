import express from 'express';
import api from '../services/api.ts';

const app = express();
app.disable('x-powered-by');
app.use((req, _res, next) => {
    // Routing may pass the destination URL instead of the original URL.
    if (req.path === '/api/index' || req.path === '/') {
        const route = req.query.daytradeRoute;
        req.url = typeof route === 'string' && /^[a-z-]+(?:\/[a-z-]+)*$/.test(route) ? `/api/${route}` : '/api/unknown';
    }
    next();
});
app.use('/api', api);

export default app;
