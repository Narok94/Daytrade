import express from 'express';
import { fileURLToPath } from 'node:url';
import api from './services/api.ts';

const app = express();
const port = Number(process.env.PORT ?? 3000);
const dev = process.argv.includes('--dev');
app.disable('x-powered-by');
app.use('/api', api);

if (dev) {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
} else {
    const dist = fileURLToPath(new URL('./dist/', import.meta.url));
    app.use(express.static(dist));
    app.get('/{*path}', (req, res) => {
        if (req.path.startsWith('/assets/')) {
            res.sendStatus(404);
            return;
        }
        res.sendFile('index.html', { root: dist });
    });
}

app.listen(port, process.env.HOST ?? '127.0.0.1', () => {
    console.log(`Daytrade iniciado na porta ${port}`);
});
