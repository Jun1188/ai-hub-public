# AI Hub Lite · Game & Content Analysis

**2.1.1-public.1 · Windows x64 · Free desktop edition**

**[Windows x64 설치 파일 다운로드 (.exe)](https://github.com/Jun1188/ai-hub-public/releases/download/v2.1.1-public.1/AI-Hub-Lite-Setup-2.1.1-public.1.exe)** · [릴리스 노트](https://github.com/Jun1188/ai-hub-public/releases/tag/v2.1.1-public.1) · [SHA-256 확인 파일](https://github.com/Jun1188/ai-hub-public/releases/download/v2.1.1-public.1/SHA256SUMS.txt)

GitHub 로그인 없이 다운로드할 수 있습니다. 코드 서명이 없는 설치 파일이므로 Windows에서 경고가 표시될 수 있습니다.

게임의 프레임이 느려지는 구간과 콘텐츠가 차지하는 용량을 내 PC에서 확인하세요. 첫 화면의 분석 도구에는 로그인, 서버, 결제나 API 키가 필요하지 않습니다.

1. **게임 프레임 분석**에서 내 게임의 PresentMon CSV를 엽니다. 프로세스와 스왑 체인, 시간 단위, 목표 FPS를 선택합니다. P95와 P99는 각각 측정값의 95%, 99%가 그 이하였던 프레임 시간입니다. 상위 5개 구간의 시각은 선택한 첫 행 기준입니다. 원인을 확정하려면 같은 장면에서 조건을 바꿔 다시 측정하세요.
2. **콘텐츠 용량 분석**에서 이미지, 영상, 오디오 또는 게임 리소스를 선택합니다. 큰 순서로 정렬된 목록에서 해상도, 길이와 바이트가 동일한 사본을 확인합니다. 자동 삭제하지 않습니다. 원본 파일 용량은 런타임 메모리 사용량과 다릅니다.
3. **요약 JSON 저장**으로 결과를 보관합니다. 파일명, 절대 경로, PID, 스왑 체인 주소, 파일 해시와 원문은 제외합니다. 수치와 상대 시간도 작업 특성을 드러낼 수 있으니 공유 전 검토하세요.

### Supported input

Use a UTF-8 PresentMon export with ProcessID, SwapChainAddress, TimeInSeconds / TimeInMs / CPUStartTime, and FrameTime or MsBetweenPresents. Choose the recorded CPUStartTime unit. Raw QPC or date clocks, ambiguous columns, non-application frame types and non-increasing timestamps are rejected. Limit 16 MiB and 50,000 rows. Percentiles use positive durations and nearest ranks. Results describe submissions, not displayed FPS.

Select up to 500 assets. Duplicate detection compares equal-size files by SHA-256 up to 32 MiB per file and 256 MiB total. Unchecked candidates are counted. Media metadata depends on installed decoder support. The dashboard also provides a static portfolio starter with six section choices, a schedule lower bound calculator and normalized Windows event inspection.

### Editions and privacy

The free desktop package includes the entire current analysis and export workflow. Optional offline design and batch-analysis packs are concepts only. There is no checkout, hosted service, license server or paid entitlement in this version. The package list describes availability only. Future paid content must be distributed separately from the public source. Existing MIT rights are unchanged.

This edition selectively ports the 2.1.1 timing, scheduling, Windows event and web template components onto the isolated Lite application. It excludes private profiles, automation and development history. Older installer checks below apply only to their named versions.

## Desktop capabilities

A public Windows desktop variant of AI Hub. This repository contains the application source rather than only the earlier four safety utilities. It uses a separate application ID and a separate data directory; existing private Hub installations are not imported.

The initial public profile includes local resource/status views, debugging (including hardfault dump reading and RenderDoc/PresentMon parsers), source analysis and learning, a knowledge browser, local memory, Resource Hub, Creation Studio (web, map, and node graph editors with provider adapters), bounded workflow pipelines, skill evaluation views (read-only unless a user connects an explicit repo), and the HerdR orchestration screen. Optional tools and authenticated providers must be configured by their owner. Missing tools are reported as unavailable. This build does not ship account credentials or models.

Automatic account discovery, credential reuse, private repository updates, Google Drive mirroring, Discord collection/publication, login startup and background model preparation are disabled. The MCP HTTP listener is off by default. Source and memory stay on the local machine unless the user explicitly configures and uses an external provider.

## Build

Windows x64, Node 24 and npm are required for development. Run `npm ci`, then `npm run test:public`. Runtime inputs are pinned in `scripts/release-runtimes.json`; `scripts/Verify-ReleaseRuntimes.ps1` verifies them before and after packaging. In PowerShell, run `./scripts/Get-PublicReleaseInputs.ps1 -DownloadRoot <new-build-input-folder>` to fetch the official pinned Electron, Node and HerdR inputs and set `AIHUB_ELECTRON_ZIP` in that shell. Then run `npm run dist -- --publish never`. The vendor executables are build inputs rather than Git-tracked files. The Windows workflow performs the same build followed by an isolated install/first-paint/uninstall check.

## Install and use

[Download the Windows x64 installer](https://github.com/Jun1188/ai-hub-public/releases/download/v2.1.1-public.1/AI-Hub-Lite-Setup-2.1.1-public.1.exe) and run it to install AI Hub Lite for your user account. Open **AI Hub Lite** from its own shortcut. The dashboard shows local state; memory saves local notes; source analysis uses files chosen by the user. Existing private Hub profiles and client MCP configuration are not migrated. Closing the window exits by default. Uninstall through Windows installed-app settings; user data is retained unless the user removes it separately.

This is a public Lite variant, not a complete reproduction of the maintainer's private operational setup. Full-only background publishing and deployment automation are intentionally outside the public profile. See `public-profile.json` for the source boundary and `VALIDATION.md` for the exact checks and limitations. Until validation is complete, source previews are not an installation-success claim.

**Changes and known limitations in 1.32.70-public.1:** includes HerdR 0.9.5 adapter updates (prompt-separator handling, Codex idle/done completion waits, pane PATH handling, and mailbox sync), hardfault dump reader UI, Resource Hub, Creation Studio visual map/node editors, bounded pipeline log waits, and wheel safety gates. Bundled HerdR, Node, and offline unit tests run in synthetic harnesses; real HerdR CLI execution, external cloud/local providers, Claude onboarding, and Antigravity workspace trust require the user's own tools and direct interaction. A successful agent task handoff is not certified by the package/version checks alone.

## License

Project code: MIT, copyright 2026 Jun1188. Third-party components retain their own licenses; see `THIRD-PARTY-NOTICES.md` and the included vendor license files. No signing certificate is bundled; any unsigned installer must be identified as unsigned in the release notes.
