const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and parsing of JSON payloads
app.use(cors());
app.use(express.json());

// Serve static frontend files from the 'public' directory
app.use(express.static(path.join(__dirname, 'public')));

// In-memory storage for the latest ESP32 sensor data
let latestIotData = {
  ir: 0,
  sos: false,
  lastUpdated: null
};

// POST Endpoint: Receives data from ESP32
app.post('/api/iot/update', (req, res) => {
  const { ir, sos } = req.body;

  // Basic validation: ensure expected fields are present
  if (ir === undefined || sos === undefined) {
    console.warn('⚠️ Received malformed update payload:', req.body);
    return res.status(400).json({
      error: 'Invalid payload. "ir" (number) and "sos" (boolean) are required.'
    });
  }

  // Update in-memory state
  latestIotData = {
    ir: Number(ir),
    sos: Boolean(sos),
    lastUpdated: new Date().toISOString()
  };

  // Log incoming telemetry
  console.log(`[${latestIotData.lastUpdated}] 📥 Telemetry Received -> IR: ${latestIotData.ir} | SOS: ${latestIotData.sos ? '🚨 ACTIVE' : '✅ SAFE'}`);

  return res.status(200).json({
    status: 'success',
    message: 'Data updated successfully',
    data: latestIotData
  });
});

// GET Endpoint: Serves latest data to the frontend dashboard
app.get('/api/iot/data', (req, res) => {
  res.status(200).json({
    ir: latestIotData.ir,
    sos: latestIotData.sos,
    lastUpdated: latestIotData.lastUpdated
  });
});

// Catch-all route to serve index.html for undefined frontend routes (helps prevent 404s)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Simple Error Handler
app.use((err, req, res, next) => {
  console.error('❌ Server Error:', err.message);
  res.status(500).json({
    error: 'Internal Server Error',
    message: err.message
  });
});

// Start the Express server
app.listen(PORT, () => {
  console.log(`🚀 IoT Health Monitor Server is running on port ${PORT}`);
  console.log(`📡 Dashboard accessible at: http://localhost:${PORT}`);
  console.log(`📥 ESP32 telemetry endpoint: http://localhost:${PORT}/api/iot/update`);
});
