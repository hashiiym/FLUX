# FLUX — Arduino Library Manager Submission Guide & Checklist (`FluxClient 0.1.0`)

**Prepared Date:** 24 December 2026  
**Library Name:** `FluxClient`  
**Version:** `0.1.0`  
**Standalone Directory:** [`release/FluxClient/`](../release/FluxClient/)  
**Versioned ZIP Release:** [`release/FluxClient-0.1.0.zip`](../release/FluxClient-0.1.0.zip)  
**Standalone Repository:** `https://github.com/hashiiym/FluxClient` (`main` @ `a07c48c`, tag `0.1.0`)  
**Submission Status:** **Standalone Repo & Tag Pushed (`0.1.0`); `arduino-lint` Passed Post-Push — Ready for GitHub Release Asset Attachment & Registry PR Submission**

---

## 1. Pre-Submission Audit Summary

| Check | Result | Evidence / Notes |
|---|---|---|
| **Library Name Availability (`FluxClient`)** | **AVAILABLE** | Verified against official Arduino Library Manager index (`arduino-cli lib search --names "FluxClient"` returned no exact match; `repositories.txt` had 5 `flux` substrings, none named `FluxClient`). |
| **Standalone Structure** | **PASS** | `release/FluxClient/` contains root `library.properties`, `LICENSE` (MIT), `README.md`, `keywords.txt`, `.gitignore`, `src/FluxClient.h`, `src/FluxClient.cpp`, `examples/FluxSyntheticQuickstart/`, and `examples/FluxDhtLedNode/`. |
| **Dependencies in `library.properties`** | **VERIFIED** | `depends=PubSubClient,ArduinoJson` matches exact Library Manager index names (`PubSubClient`, `ArduinoJson`). `DHT sensor library` + `Adafruit Unified Sensor` are kept optional in `README.md` for `FluxDhtLedNode` only so telemetry-only users are not forced to pull sensor drivers. |
| **Official Arduino Lint (`1.3.0`)** | **PASS** | `arduino-lint --compliance strict --library-manager submit release/FluxClient` reported **0 ERRORS, 0 WARNINGS** post-push against live `https://github.com/hashiiym/FluxClient`. |
| **ESP32 Example Compilation (`esp32:esp32:esp32`)** | **PASS** | Isolated temp compile of `FluxSyntheticQuickstart` (`1051152` bytes / 80% flash) and `FluxDhtLedNode` (`1055776` bytes / 80% flash) exited `0` using standalone `release/FluxClient`. |
| **Credential & Host Sanitization** | **PASS** | Zero `secrets.h`, `.env*`, PEM certificates, passwords, or private EMQX broker hostnames included. Public defaults require user-provided `brokerHost` (`your-broker-host.example.com` placeholder rejected at runtime if unchanged). |
| **Versioned ZIP Release** | **CREATED** | `release/FluxClient-0.1.0.zip` (`10,671` bytes, SHA-256 `BC535E305F03772B04242E61F4D25C7C11AFB620414B3F88E04EA03CECDED1B7`) packaged cleanly without `.git`. |

---

## 2. Arduino Library Registry Submission Checklist

Do **not** execute Steps 1–4 until you approve publishing a public standalone GitHub repository and release.

### Step 1 — Create Public Standalone GitHub Repository
- [x] Created public standalone repo `https://github.com/hashiiym/FluxClient` and updated `url=https://github.com/hashiiym/FluxClient` in `library.properties`.

### Step 2 — Push Standalone Contents & Tag Release `0.1.0`
- [x] Pushed `main` (`a07c48c`) and annotated tag `0.1.0` (`11` sanitized files, zero secrets) to `https://github.com/hashiiym/FluxClient.git`.
- [ ] Optional UI step on GitHub: open `https://github.com/hashiiym/FluxClient/releases/new?tag=0.1.0`, publish Release `0.1.0`, and attach `release/FluxClient-0.1.0.zip` as a downloadable asset.

### Step 3 — Verify `arduino-lint` After Public Push
- [x] Re-ran `arduino-lint --compliance strict --library-manager submit` post-push: **0 errors, 0 warnings** (including live URL check).

### Step 4 — Open Pull Request to `arduino/library-registry`
- [ ] Fork `https://github.com/arduino/library-registry`.
- [ ] Edit `repositories.txt` and insert your standalone repository URL (`https://github.com/hashiiym/FluxClient`) in alphabetical order.
- [ ] Open a Pull Request titled `Add FluxClient library` to `arduino/library-registry`.
- [ ] Monitor the automated GitHub Actions check on the PR until all automated Arduino validation checks pass cleanly.

### Step 5 — Post-Merge Verification
- [ ] Wait up to ~24 hours after PR merge for the hourly Arduino Library Index builder (`downloads.arduino.cc/libraries/library_index.json`).
- [ ] Verify in Arduino IDE (**Tools -> Manage Libraries...**) or via CLI:
  ```bash
  arduino-cli lib update-index
  arduino-cli lib search --names FluxClient
  ```

---

## 3. Ready-to-Review `arduino/library-registry` Pull Request Draft

*(Do not submit until `https://github.com/hashiiym/FluxClient` is created, pushed with tag `0.1.0`, and `library.properties` `url=` is updated & re-linted.)*

- **Standalone Publish Commands (run from `release/FluxClient/` after creating empty `hashiiym/FluxClient` repo on GitHub):**
  ```bash
  git remote add origin https://github.com/hashiiym/FluxClient.git
  git push -u origin main --tags
  ```
- **Target File in Fork (`arduino/library-registry`):** `repositories.txt` (inserted alphabetically)
  ```text
  https://github.com/hashiiym/FluxClient
  ```
- **PR Title:**
  ```text
  Add FluxClient library
  ```
- **PR Description Draft:**
  ```markdown
  Adds the official `FluxClient` ESP32 library (`0.1.0`) for the FLUX open multi-tenant IoT platform.

  - Architecture: `esp32`
  - Dependencies: `PubSubClient`, `ArduinoJson`
  - License: MIT
  - Verified locally with `arduino-lint --compliance strict --library-manager submit` (`0 errors, 0 warnings`) and `arduino-cli compile --fqbn esp32:esp32:esp32` across both bundled examples (`FluxSyntheticQuickstart`, `FluxDhtLedNode`).
  ```

