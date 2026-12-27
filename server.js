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
    '-re',
    '-f', 'webm', '-i', '-',
    '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency',
    '-b:v', '2500k', '-maxrate', '2500k', '-bufsize', '5000k',
    '-pix_fmt', 'yuv420p', '-g', '60', '-r', '30',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
    '-shortest',
    '-f', 'flv',
    `rtmp://a.rtmp.youtube.com/live2/${streamKey}`
  ]);

  ffmpeg.stderr.on('data', (d) => console.log('ffmpeg:', d.toString()));
  ffmpeg.on('close', (code) => console.log('ffmpeg exited with code:', code));

  ws.on('message', (msg) => {
    if (ffmpeg.stdin.writable) {
      ffmpeg.stdin.write(msg);
    }
  });

  ws.on('close', () => {
    console.log('Stopping YouTube Live stream...');
    try { ffmpeg.stdin.end(); } catch {}
    ffmpeg.kill('SIGINT');
  });
});

server.listen(PORT, () => console.log(`YT Relay running on port ${PORT}`));
