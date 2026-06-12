// 자동 생성 파일 — calibration.json 기반 (수정은 export-base.js에서)
// 수동 보정 2026-06-12: left_arm을 20px 위로 이동 (base/left_arm.png 픽셀 시프트 + pivot.y 251→231)
// 수동 보정 2026-06-12(2): 사용자 확정 기본값 — left_arm pivot (162,231)→(150,219), zOrder 왼팔을 몸통 뒤로
// 표준 파츠 규격: 모든 파츠는 360x480 캔버스에 제자리 배치된 PNG.
// 캔버스를 (0,0)에 겹치면 캐릭터가 완성되고, pivot은 관절 회전 중심이다.
export const RIG_SPEC = {
  "canvasWidth": 360,
  "canvasHeight": 480,
  "zOrder": [
    "left_arm",
    "right_leg",
    "left_leg",
    "body",
    "right_arm",
    "head"
  ],
  "parts": {
    "right_arm": {
      "pivot": {
        "x": 214,
        "y": 215,
        "joint": "shoulder"
      }
    },
    "body": {
      "pivot": {
        "x": 173,
        "y": 258,
        "joint": "root"
      }
    },
    "right_leg": {
      "pivot": {
        "x": 210,
        "y": 326,
        "joint": "hip"
      }
    },
    "left_leg": {
      "pivot": {
        "x": 148,
        "y": 309,
        "joint": "hip"
      }
    },
    "left_arm": {
      "pivot": {
        "x": 150,
        "y": 219,
        "joint": "shoulder"
      }
    },
    "head": {
      "pivot": {
        "x": 182,
        "y": 229,
        "joint": "neck"
      }
    },
    "accessory": {
      "pivot": {
        "x": 182,
        "y": 229,
        "joint": "neck"
      }
    }
  }
}
