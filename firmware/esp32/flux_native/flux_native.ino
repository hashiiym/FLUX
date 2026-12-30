// Native ESP32-WROOM template. Browser links two windowed-ABI entry points
// into mapped flash. Only the initial data and constant pool are copied to RAM.
#include <Arduino.h>
#include <Wire.h>
#include <SPI.h>
#include "network.h"
SET_LOOP_TASK_STACK_SIZE(32768);
extern "C" void nativeSetup(uint32_t*);
extern "C" void nativeLoop(uint32_t*);
asm(".pushsection .text.flux_native,\"ax\"\n"
    ".balign 4\n.global nativeSetup\nnativeSetup:\n.space 4\n"
    ".global nativeLoop\nnativeLoop:\n.space 131068\n.popsection\n");
const uint8_t initial[17408] __attribute__((used)) = "FLUX_NATIVE_V2";
uint32_t context[256];
uint8_t* memory;
uint64_t configured = 0;
[[noreturn]] void stopSketch(const char* message);
[[noreturn]] void stopSketch(const char* message) {
  Serial.println(message);
  while (true) delay(1000);
}
#include "numeric.h"
bool outputPin(uint32_t pin) {
  return pin == 2 || pin == 4 || pin == 5 || (pin >= 12 && pin <= 19) ||
         (pin >= 21 && pin <= 23) || (pin >= 25 && pin <= 27) || pin == 32 || pin == 33;
}

uint32_t deviceIO(uint32_t op, uint32_t a, uint32_t b) {
  switch (op) {
    case 1:
      if (outputPin(a) && b <= 1) {
        pinMode(a, b ? OUTPUT : INPUT);
        configured |= 1ULL << a;
      } else stopSketch("Unsupported GPIO mode");
      break;
    case 2:
      if (!outputPin(a) || !(configured & (1ULL << a))) stopSketch("Configure GPIO first");
      digitalWrite(a, b != 0);
      break;
    case 3: delay(a); break;
    case 4: Serial.write((uint8_t)a); break;
    case 5: return (millis());
    case 6:
      if (!outputPin(a) || !(configured & (1ULL << a))) stopSketch("Configure GPIO first");
      return (digitalRead(a));
    default: stopSketch("Unsupported operation");
  }
  return (0);
}

uint32_t networkIO(uint32_t op, uint32_t offset, uint32_t value) {
  using namespace pilot;
  switch (op) {
    case 0: return (start());
    case 1: return (client.isConnected());
    case 2: return (client.isConnected() && client.shouldPublishNow());
    case 3: return (WiFi.status() == WL_CONNECTED);
    case 4: return ((uint32_t)WiFi.RSSI());
    case 5: return (client.isTimeSynced());
    case 6:
      if (offset < 32 || offset > 39 || offset == 37 || offset == 38) stopSketch("ADC1 pin required");
      return (analogRead(offset));
  }
  uint32_t size = 65536;
  if (!offset || offset >= size) stopSketch("Invalid channel");
  const char* name = (const char*)memory + offset;
  size_t n = strnlen(name, min(size-offset,49UL));
  if (!n || n > 48 || n >= size-offset) stopSketch("Invalid channel length");
  for (size_t i=0; i<n; ++i) {
    if (!isalnum((unsigned char)name[i]) && name[i]!='_' && name[i]!='-') stopSketch("Invalid channel character");
  }
  if (op == 10) {
    if (!outputPin(value)) stopSketch("Invalid switch pin");
    pinMode(value, OUTPUT);
    configured |= 1ULL << value;
    switchPin = value;
    strcpy(switchChannel,name);
    return (1);
  }
  if (!client.isConnected() || !client.shouldPublishNow()) return (0);
  if (op == 11) return (client.publishSingle(name,(long)(int32_t)value));
  if (op == 12) return (client.publishSingle(name,value != 0));
  if (op == 13) {
    float number;
    memcpy(&number,&value,4);
    if (isfinite(number)) return (client.publishSingle(name,(double)number));
  }
  return (0);
}

uint32_t peripherals(uint32_t op, uint32_t a, uint32_t b) {
  if(op>=16 && op<=25) return Serial.print(bitsOf<double>(pairBits(a,b)),int(op-16));
  if(op==26) return Serial.print((long long)pairBits(a,b));
  if(op==27) return Serial.print((unsigned long long)pairBits(a,b));
  switch (op) {
    case 1: return Wire.begin();
    case 2: Wire.beginTransmission(a); return 0;
    case 3: return Wire.write((uint8_t)a);
    case 4: return Wire.endTransmission((bool)a);
    case 5: return Wire.requestFrom((uint8_t)a,(size_t)min(b,128UL));
    case 6: return Wire.available();
    case 7: return Wire.read();
    case 8: SPI.begin(); return 0;
    case 9: return SPI.transfer((uint8_t)a);
    case 10:
      if (!outputPin(a) || b > 255) stopSketch("Invalid PWM output");
      analogWrite(a,b); return 0;
    default: stopSketch("Unknown peripheral operation");
  }
}

uint32_t accessData(uint32_t op, uint32_t address, uint32_t value) {
  const unsigned size = (op==0x28 || op==0x36) ? 4 : (op==0x2e || op==0x2f || op==0x3b) ? 2 : 1;
  if (address > 65536-size) stopSketch("Data address out of range");
  if (op>=0x36) memcpy(memory+address,&value,size);
  else {
    value=0;
    memcpy(&value,memory+address,size);
    if (op==0x2c) return (int8_t)value;
    if (op==0x2e) return (int16_t)value;
  }
  return value;
}

void setup() {
  Serial.setRxBufferSize(4096);
  Serial.begin(115200);
  memory = (uint8_t*)calloc(65536,1);
  if (!memory) stopSketch("Insufficient RAM");
  // Volatile reads keep the patch regions intact under optimization.
  const volatile uint8_t* src = initial;
  if (src[0]!=0x46 || src[1]!=0x58 || src[2]!=2) stopSketch("Missing native sketch");
  for (int i=20; i<1024; i++) ((uint8_t*)context)[i]=src[i];
  for (int i=0; i<16384; i++) memory[i]=src[1024+i];
  context[0]=(uint32_t)deviceIO;
  context[1]=(uint32_t)networkIO;
  context[2]=(uint32_t)accessData;
  context[3]=(uint32_t)peripherals;
  context[4]=(uint32_t)numeric;
  Serial.println("FLUX Native v2");
  nativeSetup(context);
}

void loop() {
  pilot::service();
  nativeLoop(context);
  delay(1);
}
