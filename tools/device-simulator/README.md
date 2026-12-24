# FLUX Virtual Device Simulator

Run an isolated, explicitly labeled **Simulated** device over real **MQTTS (TLS port 8883)** to verify datastreams, Dashboards, Developer Console events, command ACKs, and LWT offline detection without physical hardware.

## Prerequisites

1. In FLUX, register a device with **Hardware Type = `Virtual Simulator`**.
2. Configure its EMQX authentication user and the 5 standard `flux/v1/devices/{id}/...` ACL rules, then click **Verify Broker** so provisioning reaches `Provisioned`.
3. Add telemetry datastreams (e.g., `temperature`, `humidity`, `rssi_dbm`) and optional actuator command channel (`led`).

## Usage

```bash
node tools/device-simulator/flux-simulator.mjs \
  --device-id <DEVICE_UUID> \
  --username <FLUX_DEV_USERNAME> \
  --password <DEVICE_MQTT_PASSWORD> \
  --interval 15
```

### Flags

| Flag | Default | Description |
| :--- | :--- | :--- |
| `--device-id` | env `FLUX_SIM_DEVICE_ID` | Device UUID in FLUX |
| `--username` | env `FLUX_SIM_USERNAME` | Dedicated `flux_dev_*` EMQX username |
| `--password` | env `FLUX_SIM_PASSWORD` | Device MQTT password |
| `--interval` | `15` | Telemetry publish interval in seconds (clamped `>= 10s` for free-tier safety) |
| `--count` | `Infinity` | Stop after N telemetry packets (use `--count 1` for a single burst) |
| `--lwt-test` | `false` | Force abrupt TCP drop so EMQX fires LWT `offline` status |
| `--fail-commands` | `false` | Respond with `failed` ACK status to test actuator error paths |
