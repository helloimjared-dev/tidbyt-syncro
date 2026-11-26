// Tidbyt + Syncro 24/7 Backend
// Displays only the overall unresolved ticket count
// - Pushes in the background so the device's night mode is respected
// - Skips updates during quiet hours (7:30pm - 8:30am Central)

const axios = require('axios');
const http = require('http');
const sharp = require('sharp');

const TIDBYT_API = 'https://api.tidbyt.com/v0';
const SYNCRO_SUBDOMAIN = process.env.SYNCRO_SUBDOMAIN || 'YOUR_SUBDOMAIN';
const SYNCRO_API = `https://${SYNCRO_SUBDOMAIN}.syncromsp.com/api/v1`;

const TIDBYT_KEY = process.env.TIDBYT_KEY;
const TIDBYT_DEVICE = process.env.TIDBYT_DEVICE;
const SYNCRO_TOKEN = process.env.SYNCRO_TOKEN;

// Stable ID so each push replaces the previous one in the device rotation
// Alphanumeric only (no hyphens/underscores) to be safe with the Tidbyt API
const INSTALLATION_ID = 'syncrotickets';

// Quiet hours: matches the device's night mode, 7:30pm to 8:30am Central
const TIMEZONE = 'America/Chicago';
const QUIET_START = 19 * 60 + 30; // 7:30pm in minutes
const QUIET_END = 8 * 60 + 30;    // 8:30am in minutes

if (
  !TIDBYT_KEY ||
  !TIDBYT_DEVICE ||
  !SYNCRO_TOKEN ||
  SYNCRO_SUBDOMAIN === 'YOUR_SUBDOMAIN'
) {
  console.error('❌ ERROR: Missing environment variables!');
  process.exit(1);
}

console.log('✅ All credentials loaded');
console.log(`📱 Tidbyt Device: ${TIDBYT_DEVICE}`);
console.log(`🔧 Syncro Subdomain: ${SYNCRO_SUBDOMAIN}`);
console.log('🔄 Starting automatic updates...\n');

function localTime() {
  return new Date().toLocaleTimeString('en-US', { timeZone: TIMEZONE });
}

function isQuietHours() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    hour: 'numeric',
    minute: 'numeric',
    hour12: false
  }).formatToParts(new Date());

  const hour = parseInt(parts.find(p => p.type === 'hour').value, 10) % 24;
  const minute = parseInt(parts.find(p => p.type === 'minute').value, 10);
  const minutesNow = hour * 60 + minute;

  // Window crosses midnight, so it's "after start OR before end"
  return minutesNow >= QUIET_START || minutesNow < QUIET_END;
}

async function updateTidbyt() {
  if (isQuietHours()) {
    console.log(`[${localTime()}] 🌙 Quiet hours, skipping update`);
    return;
  }

  try {
    console.log(`[${localTime()}] Updating ticket count...`);

    let ticketCount = 0;

    try {
      const url = `${SYNCRO_API}/tickets?ticket_search_id=50059&api_key=${SYNCRO_TOKEN}`;

      const syncroRes = await axios.get(url, {
        timeout: 10000
      });

      ticketCount = syncroRes.data.tickets?.length || 0;

      console.log(`🎫 Unresolved tickets: ${ticketCount}`);
    } catch (syncroError) {
      console.error(`❌ Syncro API error: ${syncroError.message}`);
      return;
    }

    // Display only the overall ticket count
    // Large, bold, white text on a black background
    const svgImage = `
      <svg width="64" height="32" xmlns="http://www.w3.org/2000/svg">
        <rect width="64" height="32" fill="#000000"/>
        <text
          x="32"
          y="24"
          font-family="Arial, sans-serif"
          font-size="32"
          fill="#ffffff"
          text-anchor="middle"
          font-weight="bold"
        >${ticketCount}</text>
      </svg>
    `;

    try {
      const imageBuffer = await sharp(Buffer.from(svgImage))
        .webp()
        .toBuffer();

      const base64Image = imageBuffer.toString('base64');

      const url = `${TIDBYT_API}/devices/${TIDBYT_DEVICE}/push`;

      await axios.post(
        url,
        {
          image: base64Image,
          installationID: INSTALLATION_ID,
          background: true // update quietly; don't interrupt night mode
        },
        {
          headers: {
            Authorization: `Bearer ${TIDBYT_KEY}`,
            'Content-Type': 'application/json'
          },
          timeout: 15000
        }
      );

      console.log(`✅ Tidbyt updated: ${ticketCount}\n`);
    } catch (tidbytError) {
      console.error(
        `❌ Tidbyt API error: ${
          tidbytError.response?.status || tidbytError.message
        }`
      );
      if (tidbytError.response?.data) {
        console.error(
          `   Response body: ${JSON.stringify(tidbytError.response.data)}`
        );
      }
    }
  } catch (error) {
    console.error(`❌ Update error: ${error.message}\n`);
  }
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok' }));
  } else {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Tidbyt Syncro Backend Running\n');
  }
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`🌐 HTTP Server listening on port ${PORT}\n`);
});

updateTidbyt();
setInterval(updateTidbyt, 5 * 60 * 1000);

console.log('💚 Backend running. Updates every 5 minutes.\n');

process.on('SIGTERM', () => process.exit(0));
