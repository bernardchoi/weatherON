# 2026-11-29 내부 TestFlight 통합 기록

WeatherON main, Daehyeons-Laptop. 기존 홈 카드 여백 수정 e5f4e2fd 위에 통합함.

| 대상 | 원본 | main 반영 |
| --- | --- | --- |
| 유효 경로와 주소 별칭 구분 | fix/home-premise-route, 97c4383d | fec67658 |
| 강수 시 겉옷 방수 수준 구분 | fix/wardrobe-heavy-rain, d8320a64 | ab55fa44 |
| 날씨·코디 검사 로더 보완 | 로컬 검사 변경 | 8a8408f1 |

출발 Live Activity와 심사 회귀 검사의 의존성도 현재 앱 코드에 맞게 연결함. 홈 상태·뷰포트, 방수 속성 저장·레거시 호환성, 공유 추천 규칙, 날씨·코디, correctness batch, 심사 회귀 검사, 모바일 TypeScript 검사 통과함.

fetch 후 로컬 작업 폴더 1개, stash 0개. 두 원격 수정 브랜치 모두 main에 포함됨. 스토어 이미지, 심사 영상·메모, API 권리 검토 자료와 출처 표시 증빙은 바이너리 변경이 없어 제외함. 일부 과거 원격 채팅의 현재 작업 폴더 상태는 직접 확인할 수 없어 외부 배포 대상에서 제외함.
