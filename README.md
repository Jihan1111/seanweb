# seanweb

여러 웹 프로젝트를 모아 둔 저장소입니다. UTS 웹 앱, 데스크톱 실행기, Supabase 설정은 [`UTSfolder/`](./UTSfolder/)에 정리되어 있습니다.

UTS 웹 앱은 [UTSfolder/web/](./UTSfolder/web/)에서 확인할 수 있고, 외부 공개 배포에 필요한 준비물과 설정 절차는 [웹 배포 안내](./UTSfolder/웹_배포_안내.txt)를 참고하세요.

다른 프로젝트: [FlowSim](./flowsim/), [Fourth Dimension](./fourthdimension/), [Just Web](./justweb/).

## UTS desktop launcher

The three-file cross-platform launcher source is in [`UTSfolder/launcher/`](./UTSfolder/launcher/): `UTSLauncher.py`, `platforms.json`, and `requirements.txt`. Run it with Python 3.10 or later. It detects Windows, macOS, or ChromeOS Crostini, downloads a matching UTS release only after verifying its SHA-256 sidecar, and offers a local app file picker when no compatible release is published. ChromeOS requires the Linux development environment (Crostini) and the current build supports x86_64 devices only; the launcher does not control the protected ChromeOS host.

The desktop app continues to install and verify Ollama using its existing official-installer flow, and prompts before downloading a local model. PyAutoGUI is installed in a private per-user virtual environment only after opt-in. Agentic actions are limited to reviewed clicks, printable-ASCII text, and individual keys in the focused UTS window; each batch also needs confirmation in a native dialog. It cannot run commands, browse, inspect screenshots, or control other apps. macOS may require Accessibility permission for approved input actions.

Pushing a `uts-v*` tag builds Windows, Crostini, and macOS release assets and publishes checksum sidecars for the launcher. Until a compatible release is published, use the local app picker.





---  

<img src="./.github/asset/img/ width="600" style="margin-left: 30px;>  

테스트  
 


  
  
