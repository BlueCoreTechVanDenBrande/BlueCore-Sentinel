# BlueCore Sentinel

**Global Threat Visualization**

Created by BlueCore Tech

BlueCore Sentinel is an interactive cybersecurity visualization
platform displaying observed threat intelligence on a 3D globe.

## Screenshots

### Interactive Threat Dashboard

![BlueCore Sentinel Dashboard](screenshots/sentinel-dashboard.webp)

### Fullscreen Security Operations Center

![BlueCore Sentinel SOC Mode](screenshots/sentinel-soc.webp)

## Features

- Interactive WebGL globe with country boundaries.
- Observed source-to-destination trajectories.
- Animated impact rings and atmospheric glow.
- Zoom-dependent country labels.
- Nine interactive observation category filters.
- Live source and destination country rankings.
- Fifteen-minute browser-local observation retention.
- Regional observation prioritization.
- Cloudflare Radar geographic intelligence.
- OffSeq Mirage and TTPSEC observations.
- CISA Known Exploited Vulnerabilities intelligence.
- Fullscreen SOC display.
- Configurable graphics and visual effects.

## Requirements

- Python 3.
- Modern WebGL-capable browser.
- Internet access.
- Node.js for regression testing.

## Run locally

    python3 tools/update_kev.py --serve

Open http://127.0.0.1:8765/

Cloudflare Radar requires an authorized read-only token stored at:

    ~/.config/BlueCore/Sentinel/radar.token

Never commit API credentials.

## Testing

    python3 tests/regression.py

## Data interpretation

Sentinel displays sampled observations, not every worldwide attack.
Country locations are geographic reference points.
Missing geographic coverage does not establish an absence of activity.

Retained observations preserve their original timestamps.
Reloading the browser resets the observation archive.

## Hosting

GitHub Pages supports the static frontend.
Continuously updated live intelligence requires a separate Python
backend and a secured publication mechanism.

## Intelligence providers

- OffSeq: https://mirage.offseq.com/
- TTPSEC: https://www.ttpsec.com/labs
- Cloudflare Radar: https://radar.cloudflare.com/
- CISA: https://www.cisa.gov/known-exploited-vulnerabilities-catalog

Provider data remains subject to applicable attribution, licensing
and redistribution requirements.

Third-party library licenses are included under assets/.

## Version

1.0.0 release candidate.

BlueCore Tech Security

SEE. DETECT. DEFEND.

## License

Original BlueCore Sentinel software is licensed under the MIT License.

Bundled third-party libraries, geographic datasets and external threat
intelligence retain their respective licenses and terms.
