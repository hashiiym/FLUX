// FLUX C++ beta for classic ESP32, 4 MB, Arduino ESP32 3.1.1, wasm3 0.5.0.
#include <Arduino.h>
#include <wasm3.h>
#include "network.h"

SET_LOOP_TASK_STACK_SIZE(32768);
const uint8_t payload[32784] __attribute__((used)) = "FLUX_WASM_V2";
IM3Function tick = nullptr;
uint64_t configured = 0;

bool outputPin(uint32_t pin) {
  return pin == 2 || pin == 4 || pin == 5 || (pin >= 12 && pin <= 19) ||
         (pin >= 21 && pin <= 23) || (pin >= 25 && pin <= 27) || pin == 32 || pin == 33;
}

m3ApiRawFunction(deviceIO) {
  m3ApiReturnType(uint32_t)
  m3ApiGetArg(uint32_t, op)
  m3ApiGetArg(uint32_t, a)
  m3ApiGetArg(uint32_t, b)
  switch (op) {
    case 1:
      if (outputPin(a) && b <= 1) {
        pinMode(a, b ? OUTPUT : INPUT);
        configured |= 1ULL << a;
      } else m3ApiTrap("Unsupported GPIO mode");
      break;
    case 2:
      if (!outputPin(a) || !(configured & (1ULL << a))) m3ApiTrap("Configure GPIO first");
      digitalWrite(a, b != 0);
      break;
    case 3: delay(a); break;
    case 4: Serial.write((uint8_t)a); break;
    case 5: m3ApiReturn(millis());
    case 6:
      if (!outputPin(a) || !(configured & (1ULL << a))) m3ApiTrap("Configure GPIO first");
      m3ApiReturn(digitalRead(a));
    default: m3ApiTrap("Unsupported operation");
  }
  m3ApiReturn(0);
}

m3ApiRawFunction(networkIO) {
  m3ApiReturnType(uint32_t)
  m3ApiGetArg(uint32_t, op)
  m3ApiGetArg(uint32_t, offset)
  m3ApiGetArg(uint32_t, value)
  using namespace pilot;
  switch (op) {
    case 0: m3ApiReturn(start());
    case 1: m3ApiReturn(client.isConnected());
    case 2: m3ApiReturn(client.isConnected() && client.shouldPublishNow());
    case 3: m3ApiReturn(WiFi.status() == WL_CONNECTED);
    case 4: m3ApiReturn((uint32_t)WiFi.RSSI());
    case 5: m3ApiReturn(client.isTimeSynced());
    case 6:
      if (offset < 32 || offset > 39 || offset == 37 || offset == 38) m3ApiTrap("ADC1 pin required");
      m3ApiReturn(analogRead(offset));
  }
  uint32_t size = m3_GetMemorySize(runtime);
  if (!offset || offset >= size) m3ApiTrap("Invalid channel");
  const char* name = (const char*)_mem + offset;
  size_t n = strnlen(name, min(size-offset,49UL));
  if (!n || n > 48 || n >= size-offset) m3ApiTrap("Invalid channel length");
  for (size_t i=0; i<n; ++i) {
    if (!isalnum((unsigned char)name[i]) && name[i]!='_' && name[i]!='-') m3ApiTrap("Invalid channel character");
  }
  if (op == 10) {
    if (!outputPin(value)) m3ApiTrap("Invalid switch pin");
    pinMode(value, OUTPUT);
    configured |= 1ULL << value;
    switchPin = value;
    strcpy(switchChannel,name);
    m3ApiReturn(1);
  }
  if (!client.isConnected() || !client.shouldPublishNow()) m3ApiReturn(0);
  if (op == 11) m3ApiReturn(client.publishSingle(name,(long)(int32_t)value));
  if (op == 12) m3ApiReturn(client.publishSingle(name,value != 0));
  if (op == 13) {
    float number;
    memcpy(&number,&value,4);
    if (isfinite(number)) m3ApiReturn(client.publishSingle(name,(double)number));
  }
  m3ApiReturn(0);
}

M3Result bootProgram() {
  const volatile uint8_t *size = payload + 12;
  uint32_t length = size[0] | (size[1] << 8);
  if (!length || length > 32768) return "Invalid program size";
  IM3Environment env = m3_NewEnvironment();
  if (!env) return "Environment unavailable";
  IM3Runtime runtime = m3_NewRuntime(env, 8192, NULL);
  if (!runtime) return "Runtime unavailable";
  IM3Module module = NULL;
  M3Result error = m3_ParseModule(env, &module, payload + 16, length);
  if (!error) error = m3_LoadModule(runtime, module);
  if (!error) {
    error = m3_LinkRawFunction(module, "env", "flux_io", "i(iii)", deviceIO);
    if (error == m3Err_functionLookupFailed) error = NULL;
  }
  if (!error) error = m3_LinkRawFunction(module, "env", "flux_net", "i(iii)", networkIO);
  IM3Function start = NULL;
  if (!error) error = m3_FindFunction(&start, runtime, "beginSketch");
  if (!error) error = m3_CallV(start);
  if (!error) error = m3_FindFunction(&tick, runtime, "runSketch");
  return error;
}

void setup() {
  Serial.setRxBufferSize(4096);
  Serial.begin(115200);
  M3Result error = bootProgram();
  if (error) { tick = nullptr; Serial.println(error); }
}

void loop() {
  pilot::service();
  if (!tick) { delay(1000); return; }
  M3Result error = m3_CallV(tick);
  if (error) { Serial.println(error); tick = nullptr; }
  delay(1);
}
