# 素材来源与许可

| 素材 | 作者 / 来源 | 许可 | 用在哪里 |
|---|---|---|---|
| Medieval Village MegaKit（免费版） | Quaternius，经 GitHub 仓库 J-Ponzo/gltf-medieval-village-megakit 获取 | CC0 1.0 | 所有房屋、教堂钟楼、门窗、栅栏、木箱、马车（v2 起几何沿用，贴图全部换成程序化写实贴图） |
| Soldier.glb | three.js 官方示例模型（mrdoob/three.js，examples/models/gltf），角色与动画源自 Adobe Mixamo | 随 three.js 示例分发；Mixamo 素材可免费用于项目，但不允许单独再分发原始文件 | 守卫（已重新着色，加了钢盔与背枪） |
| three.js r170（含 postprocessing 附加模块） | mrdoob 及贡献者 | MIT | 渲染引擎、GTAO、泛光、输出通道 |
| three-mesh-bvh 0.8 | gkjohnson | MIT | 子弹射线检测加速 |
| Claude-of-Duty（js/vm/ 下的手臂 IK、几何工具、动作系统、取景框架） | mshumer，github.com/mshumer/Claude-of-Duty | MIT（许可原文见 js/vm/LICENSE-claude-of-duty.txt） | 第一人称手臂与持枪动画框架；已改为右手可拉栓、去掉光学瞄具 |

其他内容——全部 PBR 贴图（建筑、地面、枪械、植被、特效）、地形、云杉与枯树、雨、雾、天空、马灯、水井、布告栏、桌椅、Gewehr 98 与鲁格 P08 枪模、诡异身影、全部音效与剧本——均为本项目程序化生成或原创。

**关于 Soldier.glb**：个人非商业项目使用问题不大。如果以后要商用或想彻底规避风险，可以换成 CC0 的角色（例如 Quaternius 的 Ultimate Animated Character Pack 或 KayKit 角色包），只需替换 `assets/soldier.glb`，并保证动画名包含 `Idle`、`Walk`、`Run`，骨骼名包含 `mixamorigHead`、`mixamorigSpine2`、`mixamorigLeftHand`、`mixamorigRightHand`（或修改 `js/enemies.js` 中对应的骨骼名）。
