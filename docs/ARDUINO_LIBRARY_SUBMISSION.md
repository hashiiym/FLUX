# FLUX — Arduino Library Manager Submission Guide & Checklist (`FluxClient 0.1.0`)

**Prepared Date:** 24 December 2026  
**Library Name:** `FluxClient`  
**Version:** `0.1.0`  
**Standalone Directory:** [`release/FluxClient/`](../release/FluxClient/)  
**Versioned ZIP Release:** [`release/FluxClient-0.1.0.zip`](../release/FluxClient-0.1.0.zip)  
**Submission Status:** **READY FOR REVIEW — Not Published or Submitted (Awaiting Owner Approval)**

---

## 1. Pre-Submission Audit Summary

| Check | Result | Evidence / Notes |
|---|---|---|
| **Library Name Availability (`FluxClient`)** | **AVAILABLE** | Verified against official Arduino Library Manager index (`arduino-cli lib search --names "FluxClient"` returned no exact match; `repositories.txt` had 5 `flux` substrings, none named `FluxClient`). |
| **Standalone Structure** | **PASS** | `release/FluxClient/` contains root `library.properties`, `LICENSE` (MIT), `README.md`, `keywords.txt`, `.gitignore`, `src/FluxClient.h`, `src/FluxClient.cpp`, `examples/FluxSyntheticQuickstart/`, and `examples/FluxDhtLedNode/`. |
| **Dependencies in `library.properties`** | **VERIFIED** | `depends=PubSubClient,ArduinoJson` matches exact Library Manager index names (`PubSubClient`, `ArduinoJson`). `DHT sensor library` + `Adafruit Unified Sensor` are kept optional in `README.md` for `FluxDhtLedNode` only so telemetry-only users are not forced to pull sensor drivers. |
| **Official Arduino Lint (`1.3.0`)** | **PASS** | `arduino-lint --compliance strict --library-manager submit release/FluxClient` reported **0 ERRORS, 0 WARNINGS** across library root and both examples. |
| **ESP32 Example Compilation (`esp32:esp32:esp32`)** | **PASS** | Isolated temp compile of `FluxSyntheticQuickstart` (`1051152` bytes / 80% flash) and `FluxDhtLedNode` (`1055776` bytes / 80% flash) exited `0` using standalone `release/FluxClient`. |
| **Credential & Host Sanitization** | **PASS** | Zero `secrets.h`, `.env*`, PEM certificates, passwords, or private EMQX broker hostnames included. Public defaults require user-provided `brokerHost` (`your-broker-host.example.com` placeholder rejected at runtime if unchanged). |
| **Versioned ZIP Release** | **CREATED** | `release/FluxClient-0.1.0.zip` packaged with clean `FluxClient/` root folder (`11` tracked files, verified entry list). |

---

## 2. Arduino Library Registry Submission Checklist

Do **not** execute Steps 1–4 until you approve publishing a public standalone GitHub repository and release.

### Step 1 — Create Public Standalone GitHub Repository
- [ ] Create a **public** GitHub repository dedicated exclusively to the library (e.g. `https://github.com/hashiiym/FluxClient`).
  > Why standalone? Arduino Library Manager clones the root of the URL added to `arduino/library-registry/repositories.txt` and requires `library.properties`, `src/`, `examples/`, and `LICENSE` at the repository root (monorepo subdirectories are rejected by the Registry indexer).
- [ ] Confirm license choice (`MIT` is pre-populated in `release/FluxClient/LICENSE`) and maintainer attribution (`Muhammed Hashim CH` in `library.properties`, or `Name <public-maintainer-email>` if desired).
- [ ] If using `https://github.com/hashiiym/FluxClient` as the library homepage instead of `https://github.com/hashiiym/FLUX`, update `url=https://github.com/hashiiym/FluxClient` in `release/FluxClient/library.properties` **after** creating that public repo (and re-run `arduino-lint --compliance strict --library-manager submit` to confirm live URL check `LP042` passes).

### Step 2 — Push Standalone Contents & Tag Release `0.1.0`
- [ ] Initialize a clean Git repository from `release/FluxClient/` (do **not** copy FLUX web/Supabase code or any `secrets.h`).
- [ ] Verify with `git ls-files` that no `secrets.h`, `.env`, `.pem`, or `.key` files exist.
- [ ] Commit to `main` and create an annotated SemVer tag matching `library.properties` (`version=0.1.0`):
  ```bash
  git tag -a 0.1.0 -m "FluxClient 0.1.0"
  git push origin main --tags
  ```
- [ ] Create a GitHub Release for tag `0.1.0` (or `v0.1.0` / `0.1.0` — note Arduino recommends tag matching `version` in `library.properties`, i.e., `0.1.0` or `v0.1.0`) and optionally attach `release/FluxClient-0.1.0.zip` as a convenience asset.

### Step 3 — Verify `arduino-lint` After Public Push
- [ ] Re-run official compliance check against the final tagged repository directory:
  ```bash
  arduino-lint --compliance strict --library-manager submit /path/to/FluxClient
  ```
- [ ] Confirm `0 errors, 0 warnings` (including `LP042` URL check against the live standalone GitHub URL).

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

