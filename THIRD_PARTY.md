# Credits and third-party notices

The project licence covers original project code and assets to the extent the contributors hold rights in them. The wave was rendered from the [project shader](art/surge.frag). The splash effect was generated with OpenAI Sound, mixed for the three-second animation and embedded in `assets/flood.webm`.

## Windows runtime

The Windows download includes [Electron](https://github.com/electron/electron) 45.8.1, its MIT licence in `LICENSE`, and the Chromium notices in `LICENSES.chromium.html`. The app's own MIT licence is in `Hydrate-or-Drown-LICENSE.txt`.

## MediaPipe

The app uses [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/1.4.0) 1.4.0 and two unmodified models from Google. The Windows folder includes the Apache 2.0 licence and upstream notices in `MediaPipe-LICENSE.txt` and `MediaPipe-NOTICE.txt`. See the MediaPipe team's [licensing guidance](https://github.com/google-ai-edge/mediapipe/issues/6355#issuecomment-5997480830) and [redistribution guidance](https://github.com/google-ai-edge/mediapipe/issues/6438#issuecomment-7835560890).

| Model | Purpose | Original file |
| --- | --- | --- |
| [Pose Landmarker Lite](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker) | Locate hands, mouth and shoulders | [Float16, version 1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) |
| [MobileNet V3 Small](https://developers.google.com/edge/mediapipe/solutions/vision/image_embedder) | Compare the bottle and mug with local examples | [Float32, version 1](https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/1/mobilenet_v3_small.tflite) |

The [MediaPipe privacy notice](https://goo.gle/mediapipe-privacy) describes on-device processing and SDK usage metrics. Hydrate or Drown loads the models locally and blocks external requests in its Electron renderer session. The model downloads happen during the source build. There is no download step for the user of the Windows ZIP.

The [lockfile](package-lock.json) records the source build dependencies and their versions.
