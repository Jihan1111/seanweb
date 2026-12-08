# seanweb

<p align="center">
  <strong>호기심에서 시작한 아이디어를 직접 탐험해 보세요.</strong><br>
  인터랙티브 실험과 학습 도구, 웹의 작은 가능성을 모은 프로젝트 컬렉션입니다.
</p>

<p align="center">
  <strong>한국어</strong> · <a href="./README.md">English</a>
</p>

<p align="center">
  <img src="./.github/asset/img/image.png" alt="seanweb 프로젝트 미리보기: Drift, Ultimate Tool for Student, W-axis, Starrelay, Kinetic Cabinet, Lifeframe" width="100%">
</p>

## 최신 버전: UTS v4.1

Ultimate Tool for Student에 음성 대화와 연결 기능이 추가로 확장되었습니다.

- **음성 대화**: 마이크 녹음, Groq 음성 변환, AI 답변, 영어 음성 합성 재생
- **비공개 음성 통화**: Supabase 시그널링을 사용하는 인증 기반 1:1 WebRTC 통화
- **Agentic AI**: 승인 후 현재 UTS 창에서만 실행되는 제한된 자동 입력 기능
- **크로스 플랫폼 실행기**: Windows, macOS, ChromeOS Crostini 릴리스 다운로드와 SHA-256 검증
- **공유 패키지**: 브라우저 실행기와 선택형 Windows 데스크톱 패키지
- **로컬 AI**: Ollama 설치·모델 선택·로컬 채팅 검증
- **클라우드 연동**: Supabase 계정, 공유 채팅, 접속 상태, 관리자 기능

## 프로젝트 둘러보기

| 프로젝트 | 소개 | 바로가기 |
| --- | --- | --- |
| **Drift** | 드래그로 색의 흐름을 만들고, 브러시와 흐름을 조절해 이미지로 저장하는 유체 아트 캔버스입니다. | [Drift 열기](./flowsim/index.html) · [프로젝트 안내](./flowsim/README_Drift.md) |
| **Ultimate Tool for Student (UTS)** | 학생을 위한 웹 앱입니다. 데스크톱 실행기와 설정 안내는 `UTSfolder/`에 있습니다. | [UTS 열기](./UTSfolder/web/index.html) · [프로젝트 안내](./UTSfolder/README.md) |
| **W-axis** | 6개 좌표 평면에서 회전하는 테서랙트를 통해 4차원 기하를 탐험합니다. | [W-axis 열기](./fourthdimension/index.html) · [프로젝트 안내](./fourthdimension/README_W-axis.md) |
| **Starrelay** | 세 가지 별빛 퍼즐과 브라우저에 맵을 영구 저장하는 에디터를 갖춘 독립형 게임입니다. | [Starrelay 플레이](./starrelay/index.html) · [프로젝트 안내](./starrelay/README.md) |
| **Kinetic Cabinet** | 물체를 잡고 던지거나 밀고, 스프링으로 연결하는 독립형 2D 물리 놀이터입니다. | [Kinetic Cabinet 열기](./kinetic-lab/index.html) · [프로젝트 안내](./kinetic-lab/README.md) |
| **Lifeframe** | 실제 화면 픽셀 크기로 셀을 그리고 비트 패킹 엔진으로 실행하는 Conway 생명 게임입니다. | [Lifeframe 플레이](./lifeframe/index.html) · [프로젝트 안내](./lifeframe/README.md) |
| **seanweb** | 프로젝트 컬렉션을 한곳에서 둘러볼 수 있는 랜딩 페이지입니다. | [컬렉션 열기](./justweb/index.html) · [프로젝트 안내](./justweb/README_seanweb.md) |

## 시작하기

브라우저에서 [`justweb/index.html`](./justweb/index.html)을 열면 전체 프로젝트를 둘러볼 수 있습니다. 각 프로젝트는 독립적으로 실행되는 웹 경험입니다.

UTS 데스크톱 앱을 실행하려면 [`UTSfolder/`](./UTSfolder/)에서 터미널을 열고 다음 명령을 실행하세요.

```powershell
npm ci
npm start
```

데스크톱 테스트와 패키징 명령, 배포 안내는 [UTS 프로젝트 가이드](./UTSfolder/README.md)와 [웹 배포 안내](./UTSfolder/웹_배포_안내.txt)를 참고하세요.

## 저장소 구성

- [`flowsim/`](./flowsim/) — Drift 유체 시뮬레이션
- [`fourthdimension/`](./fourthdimension/) — W-axis 4차원 기하 탐험
- [`starrelay/`](./starrelay/) — 독립 실행형 별빛 경로 퍼즐 게임
- [`kinetic-lab/`](./kinetic-lab/) — 독립 실행형 2D 물리 놀이터
- [`lifeframe/`](./lifeframe/) — 독립형 픽셀 단위 Conway 생명 게임 에디터
- [`justweb/`](./justweb/) — seanweb 프로젝트 컬렉션 랜딩 페이지
- [`UTSfolder/`](./UTSfolder/) — UTS 웹 앱, 데스크톱 앱, 실행기와 설정 안내

---

호기심이 이끄는 곳으로, 마음에 드는 프로젝트부터 시작해 보세요.
