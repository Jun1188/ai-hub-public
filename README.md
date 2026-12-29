# AI Hub Lite

AI Hub Lite는 Windows에서 **AI 에이전트와 로컬 모델을 관리하고, 프로젝트 소스를 분석하고, 리소스 제작과 반복 작업을 연결하는 데스크톱 앱**입니다. 게임 프레임과 콘텐츠 파일을 분석하는 도구도 함께 제공합니다.

Run Aider with local models, manage HerdR sessions, explore source code, create assets and organize project workflows. The Windows app also includes tools for game performance and asset analysis.

**2.1.1-public.3 · Windows x64 · Free desktop edition**

**[Windows x64 설치 파일 다운로드 (.exe)](https://github.com/Jun1188/ai-hub-public/releases/download/v2.1.1-public.3/AI-Hub-Lite-Setup-2.1.1-public.3.exe)** · [릴리스 노트](https://github.com/Jun1188/ai-hub-public/releases/tag/v2.1.1-public.3) · [SHA-256 확인 파일](https://github.com/Jun1188/ai-hub-public/releases/download/v2.1.1-public.3/SHA256SUMS.txt)

GitHub 로그인 없이 다운로드할 수 있습니다. 코드 서명이 없는 설치 파일이므로 Windows에서 경고가 표시될 수 있습니다.

## 공개판에서 할 수 있는 일

| 작업 | 메뉴와 사용 방법 |
| --- | --- |
| AI 코딩 | **작업 → 에이전트 작업실**에서 Aider와 로컬 모델을 준비하고 작업 폴더를 선택합니다. 실행 설정과 변경 대상을 검토한 후 실행하세요. |
| 제작과 프로젝트 관리 | **리소스 제작실**에서 웹·맵·노드 문서를 편집하고 **프로젝트**에서 게임 프로젝트를 등록합니다. |
| 작업 자동화 | **파이프라인**에서 작업 단계를 구성하고 실행 결과를 살펴봅니다. **이력**에서 활동과 모델별 통계를 확인합니다. |
| 스킬과 개선 | **스킬 등록**에서 단일 Markdown 스킬을 전용 보관함으로 가져와 미리 보거나 제거할 수 있습니다. **자가개선**에서 평가와 제안, 자원 현황을 검토합니다. |
| 에이전트 세션 관리 | **작업 → Herdr**에서 세션을 선택하고 실행 창을 나누거나 지시를 보냅니다. 사용할 외부 CLI의 설치와 로그인은 별도입니다. |
| 소스 탐색과 학습 | **지식·분석 → 소스 분석**에서 프로젝트 폴더를 색인하고 검색합니다. 엔진 심볼 맵, 심층 분석과 렌더링 파이프라인 도구도 이 화면에 있습니다. **학습**에서는 소스에 관한 질문과 저장한 노트를 다룹니다. AI 답변에는 사용 가능한 모델이 필요합니다. |
| 지식과 메모리 관리 | **지식 그래프**에서 자료의 연결을 살펴보고 **메모리**에서 이 PC의 노트를 관리합니다. |
| 작업 추적 | **상태·진단 → 후속 큐 / Done 큐**에서 진행 상황과 완료 기록을 구분해 봅니다. 호환되는 작업 저장소를 직접 지정해야 합니다. |
| 성능과 콘텐츠 진단 | **대시보드**에서 기기 자원, 프레임 시간과 파일 용량을 확인하고 **디버깅**에서 측정 자료를 검토합니다. 대시보드에는 정적 포트폴리오 제작 도구도 있습니다. |
| 로컬 MCP 서버 | **설정 → 로컬 MCP 연결**에서 이 PC의 서버를 켜거나 끕니다. 기본값은 꺼짐입니다. **에이전트 작업실 → MCP 연결**에서 주소를 확인하고 필요할 때만 인증 헤더를 복사합니다. 복사한 값은 시스템 클립보드에 남을 수 있습니다. |

### 공개판의 범위

공개판은 별도 사용자 폴더를 사용합니다. 외부 AI 도구에 스킬이나 MCP 연결을 자동으로 등록하지 않으며, 개인용 동기화와 백그라운드 개선 루프도 실행하지 않습니다. 추가 설정은 **설정 → 개발자 버전**에서 볼 수 있습니다.

외부 CLI, 모델, 엔진과 공급자는 별도로 준비하세요. 작업을 실행하면 선택한 프로젝트가 변경되거나 외부 서비스에 입력이 전송될 수 있습니다. 실행 전에 명령과 전송 범위를 확인하세요.

[Windows 설치 검증](VALIDATION.md)에는 메뉴와 탭 전환, 예제 분석 및 공개판 프로필 분리, 설치된 앱 파일의 키·개인정보 패턴 검사와 첫 실행 중 외부 웹 요청 관찰이 포함됩니다. 실제 외부 서비스 호출이나 개별 엔진 프로젝트의 분석 결과는 검증 범위에 포함되지 않습니다.

## 게임과 콘텐츠 분석 시작하기

게임의 프레임이 느려지는 구간과 콘텐츠가 차지하는 용량을 내 PC에서 확인하세요. 첫 화면의 분석 도구에는 로그인, 서버, 결제나 API 키가 필요하지 않습니다.

1. **게임 프레임 분석**에서 내 게임의 PresentMon CSV를 엽니다. 프로세스와 스왑 체인, 시간 단위, 목표 FPS를 선택합니다. P95와 P99는 각각 측정값의 95%, 99%가 그 이하였던 프레임 시간입니다. 상위 5개 구간의 시각은 선택한 첫 행 기준입니다. 원인을 확정하려면 같은 장면에서 조건을 바꿔 다시 측정하세요.
2. **콘텐츠 용량 분석**에서 이미지, 영상, 오디오 또는 게임 리소스를 선택합니다. 큰 순서로 정렬된 목록에서 해상도, 길이와 바이트가 동일한 사본을 확인합니다. 자동 삭제하지 않습니다. 원본 파일 용량은 런타임 메모리 사용량과 다릅니다.
3. **요약 JSON 저장**으로 결과를 보관합니다. 파일명, 절대 경로, PID, 스왑 체인 주소, 파일 해시와 원문은 제외합니다. 수치와 상대 시간도 작업 특성을 드러낼 수 있으니 공유 전 검토하세요.

### Supported input

Use a UTF-8 PresentMon export with ProcessID, SwapChainAddress, TimeInSeconds / TimeInMs / CPUStartTime, and FrameTime or MsBetweenPresents. Choose the recorded CPUStartTime unit. Raw QPC or date clocks, ambiguous columns, non-application frame types and non-increasing timestamps are rejected. Limit 16 MiB and 50,000 rows. Percentiles use positive durations and nearest ranks. Results describe submissions, not displayed FPS.

Select up to 500 assets. Duplicate detection compares equal-size files by SHA-256 up to 32 MiB per file and 256 MiB total. Unchecked candidates are counted. Media metadata depends on installed decoder support. The dashboard also provides a static portfolio starter with six section choices, a schedule lower bound calculator and normalized Windows event inspection.

### Editions and privacy

The free desktop package includes the entire current analysis and export workflow. Optional offline design and batch-analysis packs are concepts only. There is no checkout, hosted service, license server or paid entitlement in this version. The package list describes availability only. Future paid content must be distributed separately from the public source. Existing MIT rights are unchanged.

This edition selectively ports the 2.1.1 timing, scheduling, Windows event and web template components onto the isolated Lite application. It excludes private profiles, personal background jobs and private development history. Older installer checks below apply only to their named versions.

## Desktop capabilities

A public Windows desktop variant of AI Hub. This repository contains the application source rather than only the earlier four safety utilities. It uses a separate application ID and a separate data directory; existing private Hub installations are not imported.

The public edition includes the agent workspace, Creation Studio, pipelines, game projects, activity history, a private skill library, evaluation and review tools, and engine source analysis. The built-in skill library belongs to AI Hub Lite and does not install skills into other tools. Queue views require a compatible repository. External agents, engines and model providers require separate setup.

Automatic account discovery, credential reuse, private repository updates, Google Drive mirroring, Discord collection/publication, login startup and background model preparation are disabled. The MCP HTTP listener is off by default. Source and memory stay on the local machine unless the user explicitly configures and uses an external provider.

## Build

Windows x64, Node 24 and npm are required for development. Run `npm ci`, then `npm run test:public`. Runtime inputs are pinned in `scripts/release-runtimes.json`; `scripts/Verify-ReleaseRuntimes.ps1` verifies them before and after packaging. In PowerShell, run `./scripts/Get-PublicReleaseInputs.ps1 -DownloadRoot <new-build-input-folder>` to fetch the official pinned Electron, Node and HerdR inputs and set `AIHUB_ELECTRON_ZIP` in that shell. Then run `npm run dist -- --publish never`. The vendor executables are build inputs rather than Git-tracked files. The Windows workflow performs the same build followed by an isolated install/first-paint/uninstall check.

## Install and use

[Download the Windows x64 installer](https://github.com/Jun1188/ai-hub-public/releases/download/v2.1.1-public.3/AI-Hub-Lite-Setup-2.1.1-public.3.exe) and run it to install AI Hub Lite for your user account. Open **AI Hub Lite** from its own shortcut. The dashboard shows local state; memory saves local notes; source analysis uses files chosen by the user. Existing private Hub profiles and client MCP configuration are not migrated. Closing the window exits by default. Uninstall through Windows installed-app settings; user data is retained unless the user removes it separately.

This is a public Lite variant, not a complete reproduction of the maintainer's private operational setup. Full-only background publishing and deployment automation are intentionally outside the public profile. See `public-profile.json` for the source boundary and `VALIDATION.md` for the exact checks and limitations. Until validation is complete, source previews are not an installation-success claim.

### Earlier development history

**1.32.70-public.1** (historical source changes, not the current menu) includes HerdR 0.9.5 adapter updates (prompt-separator handling, Codex idle/done completion waits, pane PATH handling, and mailbox sync), hardfault dump reader UI, Resource Hub, Creation Studio visual map/node editors, bounded pipeline log waits, and wheel safety gates. Bundled HerdR, Node, and offline unit tests run in synthetic harnesses; real HerdR CLI execution, external cloud/local providers, Claude onboarding, and Antigravity workspace trust require the user's own tools and direct interaction. A successful agent task handoff is not certified by the package/version checks alone.

## License

Project code: MIT, copyright 2026 Jun1188. Third-party components retain their own licenses; see `THIRD-PARTY-NOTICES.md` and the included vendor license files. No signing certificate is bundled; any unsigned installer must be identified as unsigned in the release notes.
