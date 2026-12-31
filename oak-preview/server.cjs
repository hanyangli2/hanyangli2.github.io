// Run "node oak-preview/server.cjs". Doodles stay in memory.
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');

async function preview() {
    const html = await fs.readFile(path.join(__dirname,'../index.html'),'utf8');
    return html
        .replace(/const DB_URL = .*?;/, "const DB_URL = '/api/doodles';")
        .replace(/const DB_HEADERS = .*?;/, 'const DB_HEADERS = {};');
}

const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.webp':'image/webp',
    '.jpeg':'image/jpeg','.ttf':'font/ttf','.png':'image/png','.jpg':'image/jpeg'};
function createServer() {
    const doodles = [];
    return http.createServer(async (req,res) => {
        const pathname = req.url.split('?')[0];
        if (pathname === '/ideas') {
            res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
            return res.end(await fs.readFile(path.join(__dirname,'ideas.html')));
        }
        if (pathname === '/phone') {
            res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
            return res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
                <title>Desk · phone preview</title>
                <style>body{margin:0;background:#262322;display:grid;place-items:center;height:100dvh}
                iframe{border:none;width:min(390px,100vw);height:min(844px,100dvh)}</style>
                <iframe title="Desk on a phone" src="/"></iframe>`);
        }
        const file = pathname === '/' ? 'index.html' : pathname.slice(1);
        if (file === 'api/doodles') {
            res.setHeader('Content-Type','application/json');
            if (req.method !== 'POST') return res.end(JSON.stringify(doodles));
            if (req.headers['sec-fetch-site'] !== 'same-origin') return res.writeHead(403).end();
            let body = '';
            for await (const chunk of req) {
                body += chunk;
                if (body.length > 1024*1024) return res.writeHead(413).end();
            }
            try {
                const row = {...JSON.parse(body), id:doodles.length+1, created_at:new Date().toISOString()};
                doodles.push(row);
                return res.end(JSON.stringify([row]));
            } catch { return res.writeHead(400).end(); }
        }
        const type = file==='assets/doodle-guard.bin' ? 'application/octet-stream' : types[path.extname(file)];
        if (!type || !/^(assets\/(fonts\/)?)?[\w.-]+$/.test(file)) return res.writeHead(204).end();
        try {
            const data = file==='index.html' ? await preview() :
                await fs.readFile(path.join(__dirname,'..',file));
            res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'}).end(data);
        } catch { res.writeHead(404).end(); }
    });
}
module.exports = {createServer};
if (require.main === module) createServer().listen(4174,'127.0.0.1',()=>console.log('http://127.0.0.1:4174/'));
