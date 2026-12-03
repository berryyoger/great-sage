# 데스크톱 보조 제작 원본

[일식 답변의 이전 시연](film/eclipse-anime-preview.mp4)은 질문 입력부터 마지막 한국어 자막까지 브라우저 화면과 당시 일본어 음성을 함께 녹화한 10.7초 영상이다. 현재 음성은 [F1 음색 전후 비교](voice/f1-voice-ab.mp3)에서 들을 수 있다.

## 두 질문 영상

완성 영상 question-to-answer.mp4의 편집용 소스는 film/에 있다. film.js에는 일식·저울 장면과 한국어 자막이 들어 있고 render-film.cjs의 meta는 두 질문과 답변의 시작 시각을 정한다. question-eclipse.wav와 question-weight.wav는 원래 편집에 사용한 한국어 질문 트랙이다. 일본어 답변은 사이트의 assets/eclipse.mp3, assets/weight.mp3를 사용한다. 원본 한국어 글꼴을 사용하려면 Noto Sans CJK KR과 Noto Serif CJK KR을 설치한다.

렌더링에는 Node.js, Playwright와 Chromium, FFmpeg·FFprobe가 필요하다. 오디오를 믹싱하려면 Python의 NumPy와 SciPy가 필요하다. 데스크톱에서 film/으로 이동한 뒤 아래 명령을 실행한다. 기존 Chromium을 쓸 때는 CHROMIUM_PATH로 실행 파일을 지정할 수 있다.

```sh
npm install --no-save playwright
npx playwright install chromium
node render-film.cjs
python compose.py ../../../assets/eclipse.mp3 ../../../assets/weight.mp3
python finish-film.py
```

결과는 film/build/question-to-answer.mp4다. 1920×1080, 30fps, 20.70초 영상과 음성을 결합하고 재생 길이와 621개 영상 프레임을 점검한다. 정지 프레임만 확인하려면 node render-film.cjs --stills를 사용한다.

film/assets에는 원래 영화에 사용한 태양·지구·달 이미지가 있다. 이미지를 다시 생성하려면 같은 폴더에 [Natural Earth 육지 자료](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson)를 land.geojson으로 저장하고 Python과 NumPy·SciPy·Pillow로 make_bodies.py를 실행한다. [Natural Earth 이용 조건](https://www.naturalearthdata.com/about/terms-of-use/)

## 음성 편집

웹에서 재생하는 일본어 답변은 합성 음성이다. 애니메이션 1기 11화의 「解」와 본문 사이 약 0.70초의 쉼, 23화의 결과 보고와 확인 질문을 발화별 연출의 기준으로 삼았다. 시각은 각 회차의 정식 일본어 미리보기 시작 기준이다. [원작 장면과 출처](reference/장면근거.md)

- 브라우저가 합성한 1.15초 차임과 F1 첫말을 같은 시각에 시작한다. 「解」 직접음은 약 252ms이며, 첫말 시작에서 본문 시작까지는 740ms다. 「問」은 약 290ms의 직접음 뒤에 200ms를 쉰다. 별도 녹음한 「了」「是」「否」는 각각 890ms, 790ms, 740ms를 기준으로 다음 구절을 시작한다. 세 음원은 `synthesize.py <모델 폴더> --only ryo ze hi --output <출력 폴더>`로 다시 만들 수 있다. [합성 스크립트](voice/synthesize.py) · [解와 問의 길이·억양 편집](voice/render-markers.py)
- 표식은 재생할 음성 구간의 50ms RMS를 보간해 움직인다. 자막이 화면을 넘으면 200ms 이상 이어진 발화 중간의 쉼 중에서 페이지 분량에 가까운 지점을 고른다. 적절한 쉼이 없거나 무음 모드이면 화면에 들어가는 번역문 분량을 기준으로 나눈다. [음성 분석과 페이지 시점](../../speech-dynamics.js)
- 일식과 무게 본문 네 구절은 F1 녹음을 MP3로 저장했다. 새 질문에 대한 일본어 대사는 설치된 로컬 합성기가 같은 모델과 화자 번호 0으로 읽는다. 읽기가 모호한 한자·숫자의 처리는 Open JTalk 사전을 사용한다. [예시 음원 제작](voice/render-sections.py) · [일반 질문 음성 합성](../../local-speech/synthesize.py) · [Supertonic 합성기 문서](https://k2-fsa.github.io/sherpa/onnx/tts/supertonic.html)
- 마지막 판정이나 확인 질문에서는 브라우저가 모음의 높이 변화를 측정한다. 억양이 평탄하면 유성음만 일부 낮추거나 올리고, 이미 충분히 움직이면 합성된 억양을 살린다. 직접음은 중앙에 두고 첫 반사음은 왼쪽 47ms, 오른쪽 59ms 뒤에 보낸다. 다음 구절의 첫 자음에 맞춰 잔향을 낮추고 마지막 모음 뒤에 다시 올린다. [말끝 처리](../../phrase-ending.js) · [잔향 설정](../../sound-design.js)

F1 음색 비교본은 0초에 이전 버전, 9.25초에 수정본이 시작된다. 같은 일식 대사를 사용했고, 최종 비교 녹음에서 두 버전의 음량 차이는 0.1 LU다. 「解」의 원본 파일은 두 버전이 같다. [F1 음색 전후 듣기](voice/f1-voice-ab.mp3)

이전 공간감 비교본은 0초에 공간감 조정 전, 8.40초에 조정 후가 시작된다. 당시 일식 전체 음량은 −14.68에서 −11.09 LUFS로 바뀌었다. 첫 「解」의 좌우 차 성분이 −20에서 −40dB까지 줄어드는 데 걸린 시간은 98ms에서 182ms로 늘었다. 400~5500Hz에서 각 녹음의 최대 10ms RMS를 기준으로 측정했다. [공간감과 음량 비교](voice/grand-room-ab.mp3)

앞선 구절 편집 비교본은 0초에 이전 버전, 6.48초에 구간별 편집본이 시작된다. 두 녹음의 음량은 각각 −17.99와 −18.00 LUFS다. 최종 대사는 「月が太陽と地球の間に入り、太陽の一部や全部が隠れるためです。」이다. 구절별 녹음과 연결한 문장 모두 일본어 받아쓰기에서 같은 내용으로 인식됐다. [구절별 편집 비교](voice/eclipse-sections-ab.mp3)

### 이전 제작본의 원작 비교

11화의 「解」와 당시 브라우저의 일식 답변을 같은 대역에서 측정했다. 안정된 모음의 기본주파수 중앙값은 원작 약 212Hz, 앱 약 213Hz였다. 좌우 차 성분이 가운데 성분에 이어 올라오는 시간은 106ms와 108ms였다. 방송 믹스에는 대사와 배경음이 함께 들어 있다. [비교 파형](voice/anime-voice-comparison.png) · [측정 스크립트](voice/compare-anime.py)

같은 일식 대사를 일반 답변으로 합성해 브라우저의 최종 스테레오 출력을 녹음했다. 비교본은 0초에 수정 전, 8.28초에 수정 후가 시작되며 각각 −18 LUFS로 맞췄다. 앱의 원래 재생 음량으로 측정하면 일식 예시와 일반 답변의 차이는 6.70 LU에서 0.63 LU로 줄었다. [일반 답변의 일본어 음성 전후 듣기](voice/japanese-delivery-ab.mp3)

당시 일반 답변의 「解」는 일식 예시에서 분리한 합성 음성을 재사용했다. 일식 녹음에서는 「遮る」를 살리고 「ためです」의 끝을 낮추었다. 무게 답변에서는 「同じ」와 「相当」에 강세를 주었다. [구절별 편집값](voice/shape-delivery.py)

### 이전 애드온 음향 비교

당시 시안은 [Minecraft Great Sage 0.0.7.1 배포본](https://modrinth.com/mod/great-sage/version/rBHjJbyA)의 답변 첫말 「解」와 같은 대사를 비교해 조정했다. JAR의 `assets/greatsage/sounds.json`에서 `voice.kai`가 가리키는 파일은 `assets/greatsage/sounds/voice/kai.ogg`다. 애드온은 이 파일을 한 번 재생하며 시작 차임은 별도 음원이다. 추출한 원본의 SHA-256은 `98ae9938d9953e5006fcbc4ca8744f87574d8d2fe1dc36f67268a19560144b1e`다. [제작자의 음성 마커 설명](https://wiki.astrosmp.fr/en/great-sage/sage-menu)

[원본·조정 전·조정 후 파형](voice/addon-voice-comparison.png)은 원본을 Chromium으로 디코딩한 WAV와, 같은 브라우저에서 앱의 피치 처리·필터·리버브·리미터를 거친 일식 답변의 「解」 음성만 비교한다. 세 파일의 샘플레이트는 48kHz다. 각각 10ms RMS의 최댓값을 기준으로 레벨을 맞추고 2ms마다 측정한다. 시간 0은 처음 −20dB를 넘긴 시각이다. 말끝 감쇠는 마지막 −20dB와 −50dB 통과 시각의 차이다. 원본에는 발성과 효과가 함께 들어 있다. [측정 및 도표 생성 스크립트](voice/compare-addon.py)

같은 「解」에서 −20→−50dB 감쇠는 애드온 124ms, 이전 긴 잔향 814ms, 애드온 시안 118ms였다. 발화 시작 후 마지막 −60dB 통과는 각각 576ms, 1,850ms, 572ms였다. 기존에 164ms, 293ms, 447ms에서 강했던 반복을 줄였다. 애드온 녹음에서 개별 에코의 정확한 도착 시각은 식별하지 못했다.

이전의 긴 홀 리버브 실험은 [일식 본문 파형](voice/reverb-comparison.png)과 [마지막 구절 전후 오디오](voice/eclipse-reverb-ab.wav)에 기록했다. 이 자료는 애드온 원본에 맞추기 전의 믹스다.

voice/의 WAV 다섯 개는 프로젝트에서 [Supertonic 3](https://huggingface.co/Supertone/supertonic-3) F1 기본 음성으로 생성한 일본어 원래 테이크다. 공통 첫말은 opener.wav, 각 답변의 첫째·둘째 문장은 eclipse-first/last와 weight-first/last다. 이 WAV는 잔향·박자 편집 전 원음이므로 최종 MP3와 재생 시간이 다르다. weight-cues.json은 최종 저울 답변의 한국어 자막과 일본어 구절 시각이다. 일식 답변의 실제 타이밍과 잔향 측정은 기존 제작물 voice-ja-context-analysis.json에서 확인할 수 있다.

## 장면 조사

[장면 근거](reference/장면근거.md)에 제공된 영상 네 편의 구간, TV 1기 1·11·23화의 관찰 내용과 출처를 정리했다.

## 로컬 입력과 재생 QA

프로젝트 루트에서 로컬 서버를 실행한다. `npm run qa:input`은 1280×720과 390×844 화면에서 전송 버튼·한글 조합 입력·Enter, 음성 질문 접수, 마이크 거부 후 초안 복구를 확인한다. 이 검사는 한국어 인식 결과를 모의 입력하므로 실제 마이크나 API 키 없이 실행할 수 있다. 로컬 받아쓰기는 프로젝트 루트에서 `python local-transcription/setup.py`를 실행해 설치한다.

`npm run qa`는 1440×900과 390×844에서 일식 답변의 구절별 출력 레벨, 자막 글자 경계, 장면 변화와 초기 화면 복귀를 확인한다. `npm run qa:motion`은 고정한 답변과 음성으로 문장별 사물 이동, 단면 전환, 공기 입자 운동, 동작 줄이기 설정과 이전 형식의 장면 재생을 검사한다. 3D 장면에서는 가려진 부품이 절개 뒤에 보이는지, 빈 관의 중심이 뚫려 있는지, 후속 요청이 같은 모형을 다른 시점에서 보여 주는지 검사한다. 수치 비교와 예문 강조도 두 화면 크기에서 검사한다.

포트가 다르면 각 명령 끝에 `-- http://127.0.0.1:3100/`을 붙인다. 세 검사 모두 Playwright와 Chrome을 사용한다. 이 데스크톱의 PowerShell에서는 아래처럼 번들 Playwright를 지정한다. 다른 Chromium을 사용하려면 `CHROMIUM_PATH`에 실행 파일 경로를 지정한다.

```powershell
$env:NODE_PATH = Join-Path $env:USERPROFILE '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules'
npm run qa:input
npm run qa
npm run qa:motion
```

## 일본어 구절 속도와 잔향 다시 만들기

voice/에서 timing.json의 source_boundaries_s는 원음의 구문 경계, target_intervals_s는 구문별 목표 길이(초)다. render-voice.py는 warp.c와 이 값을 사용해 각 구절의 음높이와 포먼트를 유지한 채 시간을 늘이거나 줄인다. 직접음은 중앙에, 본문 대비 약 −15 dB의 잔향은 스테레오에 더한다. 프리딜레이는 19ms, 좌우에서 측정한 감쇠 시간은 약 0.41~0.42초다.

Python에 numpy, scipy, av, praat-parselmouth를, 시스템에 C 컴파일러와 [Rubber Band의 개발 헤더·라이브러리](https://breakfastquay.com/rubberband/)를 설치한다. FFmpeg에는 rubberband, alimiter, loudnorm 필터 및 libmp3lame 인코더가 필요하다. Linux·macOS에서는 개발용 패키지의 pkg-config 경로를 설정한 뒤 voice/에서 아래와 같이 실행한다. Windows에서는 WSL에서 같은 명령을 사용하거나 네이티브로 컴파일한 warp.exe를 --warp로 지정한다.

```sh
cc -O2 warp.c -o warp $(pkg-config --cflags --libs rubberband)
python render-voice.py eclipse
python render-voice.py weight
```

각 장면의 build/하위 폴더에 구절 편집 전의 master.mp3, 최종 final.mp3, mix.wav, 편집된 구절, 직접음 자막 시각이 만들어진다. 억양만 다시 편집하려면 같은 폴더의 마스터로 `python shape-delivery.py eclipse build/eclipse/master.mp3 build/eclipse/final.mp3`를 실행한다. Rubber Band 라이브러리는 [GPL 또는 상용 라이선스](https://breakfastquay.com/rubberband/license.html)로 배포되며, 이 묶음에는 프로젝트의 호출용 C 소스만 들어 있다.

새 대사를 합성하려면 synthesize.py의 phrases를 편집한다. [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)와 numpy를 설치하고 [Supertonic 3 ONNX 배포본](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2)을 별도로 받아 압축을 푼다. voice/에서 `python synthesize.py sherpa-onnx-supertonic-3-tts-int8-2026-05-11`을 실행하면 build/new-takes에 새 WAV가 생성된다. 새로 합성한 대사를 타이밍 편집에 사용하려면 해당 구절 WAV와 timing.json의 원음 경계를 함께 갱신한다. 기존 WAV만으로 두 최종 믹스를 만드는 데 모델 다운로드는 필요하지 않다. [제작사 모델 라이선스 OpenRAIL-M](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE) · [제작사 예제 코드 MIT](https://github.com/supertone-inc/supertonic/blob/main/LICENSE) · [sherpa-onnx 라이선스](https://github.com/k2-fsa/sherpa-onnx/blob/master/LICENSE)

## 초기 흑백 프리즘 광학 실험

prism-study/studio.py는 Blender에서 비대칭 투명 결정의 면, 조명판, 카메라를 만들고 render.py는 굴절률 1.514, 1.523, 1.535의 세 영상을 각각 계산한다. finish.py가 RGB 채널을 합성해 투명 WebP를 만든다. 이 시안은 현재 웹의 흰 신호 표식보다 앞서 제작된 디자인이다.

[Blender](https://www.blender.org/download/)와 Python의 NumPy, SciPy, Pillow를 설치한 뒤 prism-study/에서 `python render.py`를 실행한다. Blender가 PATH에 없다면 BLENDER 환경 변수에 실행 파일 경로를 설정한다. 출력은 build/sage-prism.webp다. 빠른 확인에는 PRISM_PCT(해상도 백분율)와 PRISM_SAMPLES(샘플 수)를 낮출 수 있다. 프리즘 지오메트리, 조명, 셰이더는 프로젝트에서 직접 작성했다. 외부 텍스처를 참조하지 않는다. [Blender 라이선스](https://www.blender.org/about/license/)
