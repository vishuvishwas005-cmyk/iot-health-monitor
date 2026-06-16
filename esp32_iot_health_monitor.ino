/**
 * IoT Health Monitoring System - ESP32 Firmware
 * 
 * Target Hardware: ESP32 Development Board
 * Sensors: 
 *   - MAX30102 Heart Rate/Oximeter Sensor (SDA -> GPIO 21, SCL -> GPIO 22 on standard ESP32)
 *   - SOS Push Button (GPIO 4 connected to GND, utilizing Internal Pull-up)
 * 
 * Required Arduino IDE Libraries:
 *   - SparkFun MAX30102 Lobe Heart Rate (Install via Library Manager)
 * 
 * Features:
 *   - Connects to local Wi-Fi and handles auto-reconnections.
 *   - Reads live Infra-Red (IR) light absorption telemetry.
 *   - Automatic sensor fallback: If the MAX30102 sensor is not physically connected 
 *     or I2C fails, the code automatically enters "Simulation Mode" generating 
 *     realistic biometric waveforms so you can still test your dashboard!
 *   - Debounces and transmits the emergency SOS button status.
 *   - Transmits HTTP POST payloads to your deployed server.
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include "MAX30105.h" // SparkFun MAX30102 library uses the MAX30105 class

// ==========================================
// 🔧 USER CONFIGURATION
// ==========================================
// 1. Wi-Fi Credentials
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// 2. Server URL (Replace with your local IP or deployed Replit/Cloud URL)
// Example Local: "http://192.168.1.100:3000/api/iot/update"
// Example Cloud: "https://your-project.replit.app/api/iot/update"
const char* serverUrl = "https://YOUR-RENDER-APP-NAME.onrender.com/api/iot/update";

// 3. Hardware Pin Assignments
#define SOS_BUTTON_PIN 4  // GPIO 4 connected to one leg of the SOS button. Other leg to GND.

// 4. Update Interval (in milliseconds)
const unsigned long updateInterval = 1000; 

// ==========================================
// 📦 GLOBAL INSTANCES & STATE VARIABLES
// ==========================================
MAX30105 particleSensor;
bool sensorConnected = false;
unsigned long lastUpdateTime = 0;

void setup() {
  Serial.begin(115200);
  delay(1000);
  Serial.println("\n=============================================");
  Serial.println("🏥 Starting IoT Health Monitor System (ESP32)");
  Serial.println("=============================================");

  // Initialize SOS Button Pin with internal pull-up resistor.
  // The button connects GPIO 4 to Ground (GND). 
  // Pressed: LOW (0), Released: HIGH (1).
  pinMode(SOS_BUTTON_PIN, INPUT_PULLUP);
  Serial.println("✔️ SOS Button Pin initialized on GPIO 4 (INPUT_PULLUP)");

  // Initialize I2C and MAX30102 Sensor
  Serial.println("🔍 Initializing MAX30102 sensor...");
  Wire.begin(); // Join I2C bus (default pins: SDA = 21, SCL = 22)
  
  if (particleSensor.begin(Wire, I2C_SPEED_STANDARD)) {
    Serial.println("✅ MAX30102 Sensor successfully detected on I2C!");
    sensorConnected = true;
    
    // Configure sensor settings
    byte ledBrightness = 60; // Options: 0=Off to 255=50mA (typical is 60)
    byte sampleAverage = 4;   // Options: 1, 2, 4, 8, 16, 32
    byte ledMode = 2;        // Options: 1=Red only, 2=Red + IR, 3=Red + IR + Green
    byte sampleRate = 100;   // Options: 50, 100, 167, 200, 400, 800, 1000
    int pulseWidth = 411;    // Options: 69, 118, 215, 411
    int adcRange = 4096;     // Options: 2048, 4096, 8192, 16384

    particleSensor.setup(ledBrightness, sampleAverage, ledMode, sampleRate, pulseWidth, adcRange);
    Serial.println("✔️ MAX30102 Sensor configured successfully.");
  } else {
    Serial.println("⚠️ WARNING: MAX30102 sensor was NOT found on I2C.");
    Serial.println("🤖 Entering AUTOMATIC SENSOR SIMULATION MODE!");
    Serial.println("   (Telemetry will still be generated and transmitted)");
  }

  // Connect to Wi-Fi Network
  connectWiFi();
}

void loop() {
  // Verify WiFi connection before doing anything
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("❌ WiFi connection lost. Reconnecting...");
    connectWiFi();
  }

  // Handle intervals
  unsigned long currentMillis = millis();
  if (currentMillis - lastUpdateTime >= updateInterval) {
    lastUpdateTime = currentMillis;

    // 1. Read IR Value
    long irValue = 0;
    if (sensorConnected) {
      // Read actual IR value from the photodiode
      irValue = particleSensor.getIR();
      
      // If a finger is not placed on the sensor, the reading will be very low
      if (irValue < 5000) {
        Serial.println("👉 [Sensor Info] Place your finger on the sensor to get readings.");
        irValue = 0; // Set to 0 to represent idle state
      }
    } else {
      // Generate simulated IR value matching normal blood flow pulse waveform (sinusoidal + noise)
      // Simulates heart beat rhythm around 70-80 BPM
      float angle = (currentMillis / 1000.0) * 2.0 * PI * (75.0 / 60.0);
      irValue = 15000 + (sin(angle) * 3000) + random(-200, 200);
    }

    // 2. Read SOS Button Status
    // Digital Read is LOW (0) when button is pressed, HIGH (1) when not pressed.
    bool sosPressed = (digitalRead(SOS_BUTTON_PIN) == LOW);

    // 3. Construct JSON Payload string directly
    // Avoids needing the ArduinoJson library, simplifying installation for beginners.
    String payload = "{\"ir\":" + String(irValue) + ",\"sos\":" + (sosPressed ? "true" : "false") + "}";

    // 4. Transmit HTTP POST payload
    sendTelemetry(payload);
  }
}

// ==========================================
// 📡 HELPER FUNCTIONS
// ==========================================

/**
 * Handles Wi-Fi connection logic
 */
void connectWiFi() {
  Serial.print("📶 Connecting to WiFi SSID: ");
  Serial.println(ssid);
  
  WiFi.begin(ssid, password);
  
  int attempts = 0;
  // Try to connect up to 20 times (approx 10 seconds), otherwise continue to loop to prevent bricking
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✅ WiFi Connected successfully!");
    Serial.print("📶 IP Address: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\n⚠️ WiFi Connection failed. Will retry in the next cycle...");
  }
}

/**
 * Transmits the JSON telemetry payload to the Node.js Server
 */
void sendTelemetry(String jsonPayload) {
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    
    Serial.print("📤 Sending Telemetry to: ");
    Serial.println(serverUrl);
    Serial.print("   Payload: ");
    Serial.println(jsonPayload);

    // Initialize the HTTP client on target destination
    http.begin(serverUrl);
    
    // Set headers
    http.addHeader("Content-Type", "application/json");
    
    // Send POST Request
    int httpResponseCode = http.POST(jsonPayload);
    
    if (httpResponseCode > 0) {
      Serial.print("   Response Status: ");
      Serial.println(httpResponseCode);
      
      String response = http.getString();
      Serial.print("   Response Body: ");
      Serial.println(response);
    } else {
      Serial.print("   Error on sending POST request: ");
      Serial.println(http.errorToString(httpResponseCode).c_str());
    }
    
    // Release resources
    http.end();
  } else {
    Serial.println("❌ Telemetry not sent: WiFi disconnected.");
  }
}
