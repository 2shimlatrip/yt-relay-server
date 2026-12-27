const http = require('http');
const WebSocket = require('ws');
const { spawn } = require('child_process');

const PORT = process.env.PORT || 8080;
const server = http.createServer((req, res) => {
  res.writeHead(200);
  res.end('Education Hub YT Relay Server is running.');
});

const wss = new WebSocket.Server({ server });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const streamKey = url.searchParams.get('key');

  if (!streamKey) {
    ws.close();
    return;
  }

  console.log('Starting YouTube Live stream...');
  const ffmpeg = spawn('ffmpeg', [
    '-i', '-',
    '-c:v', 'libx264', '-preset', 'veryfast', '-maxrate', '2500k', '-bufsize', '5000k',
    '-pix_fmt', 'yuv420p', '-g', '60',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
    '-f', 'flv',
    `rtmp://a.rtmp.youtube.com/live2/${streamKey}`
  ]);

  ffmpeg.stderr.on('data', (d) => console.log('ffmpeg:', d.toString()));

  ws.on('message', (msg) => {
    if (ffmpeg.stdin.writable) ffmpeg.stdin.write(msg);
  });

  ws.on('close', () => {
    console.log('Stopping YouTube Live stream...');
    ffmpeg.stdin.end();
    ffmpeg.kill('SIGINT');
  });
});

server.listen(PORT, () => console.log(`YT Relay running on port ${PORT}`));
