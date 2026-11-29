# 2026-11-29 내부 TestFlight 통합 기록

WeatherON main, Daehyeons-Laptop. 기존 홈 카드 여백 수정 e5f4e2fd 위에 통합함.

| 대상 | 원본 | main 반영 |
| --- | --- | --- |
| 유효 경로와 주소 별칭 구분 | fix/home-premise-route, 97c4383d | fec67658 |
| 강수 시 겉옷 방수 수준 구분 | fix/wardrobe-heavy-rain, d8320a64 | ab55fa44 |
| 날씨·코디 검사 로더 보완 | 로컬 검사 변경 | 8a8408f1 |

출발 Live Activity와 심사 회귀 검사의 의존성도 현재 앱 코드에 맞게 연결함. 홈 상태·뷰포트, 방수 속성 저장·레거시 호환성, 공유 추천 규칙, 날씨·코디, correctness batch, 심사 회귀 검사, 모바일 TypeScript 검사 통과함.

fetch 후 로컬 작업 폴더 1개, stash 0개. 두 원격 수정 브랜치 모두 main에 포함됨. 스토어 이미지, 심사 영상·메모, API 권리 검토 자료와 출처 표시 증빙은 바이너리 변경이 없어 제외함. 일부 과거 원격 채팅의 현재 작업 폴더 상태는 직접 확인할 수 없어 외부 배포 대상에서 제외함.

Xcode Cloud 빌드 85는 ad678ad3에서 시작했으나 같은 SHA의 GitHub Source checks에서 계정 정리 검사가 실패해 내부 QA 후보를 교체함. 계정 정리·저장 코디 검사의 누락 의존성, 영어·일본어 시간대 보완 자료 번역을 수정함. 계정 생명주기 64개 사례, 코디 저장·재실행·탈퇴, 2,348개 번역 키와 네이티브 내보내기 검사 통과함.

최종 빌드 1.0.0 (86)의 Xcode Cloud 소스와 원격 main은 f0c5f143c431cba7cad56c1c3aa36d29a93a0a54로 일치함. GitHub Source checks와 iOS Archive 성공. Team (Expo) 내부 그룹에서 테스트 중 상태를 확인하고 iPhone 16 Pro Max에서 TestFlight로 설치한 뒤 기기 앱 목록의 번들 버전 86을 확인함.

2026-11-29 20:02 KST 실기기 검사 통과. 첫 실행과 완전 종료 후 재실행 모두 코디·목적지 카드 간격 26pt, 강수 예보 버튼 높이 44pt, 버튼 하단과 스크롤 영역 하단 사이 여백 약 90pt. 두 번 모두 스크롤 없이 버튼을 눌러 강수 상세 화면 진입을 확인함. 외부 배포 및 출시 보류.
