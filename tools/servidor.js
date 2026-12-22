// Servidor local mínimo para probar Eco: npm start
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const puerto = Number(process.env.PORT) || 5173;
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
  try {
    const ruta = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const archivo = normalize(join(raiz, ruta === '/' ? 'index.html' : ruta));
    if (!archivo.startsWith(raiz) || archivo.slice(raiz.length).split(sep).some(p => p.startsWith('.'))) throw new Error('fuera');
    const datos = await readFile(archivo);
    res.writeHead(200, { 'content-type': `${tipos[extname(archivo)] || 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-store' });
    res.end(datos);
  } catch {
    res.writeHead(404).end('No encontrado');
  }
}).listen(puerto, '127.0.0.1', () => console.log(`Eco en http://localhost:${puerto}`));
